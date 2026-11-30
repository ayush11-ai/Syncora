const { WebSocketServer, WebSocket } = require("ws");
const jwt = require("jsonwebtoken");
const Workspace = require("../models/Workspace");

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(payload, (err) => {
      if (err) ws.terminate();
    });
  }
}

async function attachCollabServer(httpServer) {
  const [Y, syncProtocol, awarenessProtocol, encoding, decoding] = await Promise.all([
    import("yjs"),
    import("y-protocols/sync"),
    import("y-protocols/awareness"),
    import("lib0/encoding"),
    import("lib0/decoding"),
  ]);

  const wss = new WebSocketServer({ noServer: true });
  const rooms = new Map();

  function getOrCreateRoom(roomId, workspace) {
    if (rooms.has(roomId)) return rooms.get(roomId);

    const doc = new Y.Doc();
    doc.transact(() => {
      if (workspace.html) doc.getText("html").insert(0, workspace.html);
      if (workspace.css) doc.getText("css").insert(0, workspace.css);
      if (workspace.javascript) doc.getText("javascript").insert(0, workspace.javascript);
    });

    const awareness = new awarenessProtocol.Awareness(doc);
    const room = { doc, awareness, conns: new Map() };

    doc.on("update", (update, origin) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);

      room.conns.forEach((_, client) => {
        if (client !== origin) send(client, message);
      });
    });

    awareness.on("update", ({ added, updated, removed }, origin) => {
      const changed = added.concat(updated, removed);
      if (origin && room.conns.has(origin)) {
        const controlled = room.conns.get(origin);
        added.forEach((id) => controlled.add(id));
        removed.forEach((id) => controlled.delete(id));
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
      );
      const message = encoding.toUint8Array(encoder);

      room.conns.forEach((_, client) => send(client, message));
    });

    rooms.set(roomId, room);
    return room;
  }

  function closeConnection(roomId, room, ws) {
    const controlled = room.conns.get(ws);
    if (controlled) {
      room.conns.delete(ws);
      awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(controlled), null);
    }
    if (room.conns.size === 0) {
      room.awareness.destroy();
      room.doc.destroy();
      rooms.delete(roomId);
    }
  }

  wss.on("connection", (ws, _req, { roomId, workspace }) => {
    const room = getOrCreateRoom(roomId, workspace);
    room.conns.set(ws, new Set());
    ws.isAlive = true;

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MSG_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, room.doc);
    send(ws, encoding.toUint8Array(syncEncoder));

    const states = room.awareness.getStates();
    if (states.size > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(states.keys()))
      );
      send(ws, encoding.toUint8Array(awarenessEncoder));
    }

    ws.on("message", (raw) => {
      try {
        const decoder = decoding.createDecoder(new Uint8Array(raw));
        const type = decoding.readVarUint(decoder);

        if (type === MSG_SYNC) {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MSG_SYNC);
          syncProtocol.readSyncMessage(decoder, encoder, room.doc, ws);
          if (encoding.length(encoder) > 1) send(ws, encoding.toUint8Array(encoder));
        } else if (type === MSG_AWARENESS) {
          awarenessProtocol.applyAwarenessUpdate(
            room.awareness,
            decoding.readVarUint8Array(decoder),
            ws
          );
        }
      } catch (err) {
        console.error("Yjs message error:", err.message);
      }
    });

    ws.on("close", () => closeConnection(roomId, room, ws));
    ws.on("error", () => closeConnection(roomId, room, ws));
  });

  const heartbeat = setInterval(() => {
    wss.clients.forEach((ws) => {
      if (!ws.isAlive) return ws.terminate();
      ws.isAlive = false;
      ws.ping();
    });
  }, 30000);

  wss.on("close", () => clearInterval(heartbeat));

  httpServer.on("upgrade", async (req, socket, head) => {
    try {
      const url = new URL(req.url, "http://localhost");
      if (!url.pathname.startsWith("/collab/")) return socket.destroy();

      const roomId = url.pathname.slice("/collab/".length).split("/")[0];
      const token = url.searchParams.get("token");
      if (!roomId || !token) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        return socket.destroy();
      }

      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const userId = decoded.userId || decoded.id || decoded._id;
      const workspace = await Workspace.findById(roomId).lean();

      if (!workspace || (!workspace.isPublic && String(workspace.userId) !== String(userId))) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        return socket.destroy();
      }

      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req, { roomId, workspace });
      });
    } catch {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
    }
  });
}

module.exports = { attachCollabServer };