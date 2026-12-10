const { WebSocketServer, WebSocket } = require("ws");
const jwt = require("jsonwebtoken");
const Workspace = require("../models/Workspace");

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const PERSIST_DEBOUNCE_MS = 1500;
const MAX_WS_PAYLOAD_BYTES = 512 * 1024;
const TEXT_KEYS = ["html", "css", "javascript"];
const NORMALIZE_ORIGIN = Symbol("lf-normalize");
const rooms = new Map();

function normalizeLf(str) {
  return typeof str === "string" ? str.replace(/\r\n?/g, "\n") : "";
}

function stripCrInDoc(doc) {
  const dirty = TEXT_KEYS.filter((key) => doc.getText(key).toString().includes("\r"));
  if (dirty.length === 0) return false;

  doc.transact(() => {
    for (const key of dirty) {
      const yText = doc.getText(key);
      const text = yText.toString();
      for (let i = text.length - 1; i >= 0; i--) {
        if (text.charCodeAt(i) !== 13) continue;
        yText.delete(i, 1);
        if (text.charCodeAt(i + 1) !== 10) {
          yText.insert(i, "\n");
        }
      }
    }
  }, NORMALIZE_ORIGIN);

  return true;
}

function send(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(payload, (err) => {
      if (err) ws.terminate();
    });
  }
}

function toUint8Array(val) {
  if (!val) return null;
  if (Buffer.isBuffer(val)) return new Uint8Array(val.buffer, val.byteOffset, val.byteLength);
  if (val._bsontype === "Binary" && val.buffer) return new Uint8Array(val.buffer);
  return null;
}

function syncRoomAccess(roomId, { isPublic, publicAccess }) {
  const room = rooms.get(String(roomId));
  if (!room) return;

  if (typeof isPublic === "boolean") room.isPublic = isPublic;
  if (publicAccess === "edit" || publicAccess === "view") {
    room.publicAccess = publicAccess;
    const meta = room.doc.getMap("meta");
    if (meta.get("publicAccess") !== publicAccess) {
      meta.set("publicAccess", publicAccess);
    }
  }

  room.conns.forEach((_, client) => {
    if (client.isOwner) return;
    if (!room.isPublic) {
      client.close(4003, "Workspace is now private");
    } else {
      client.canEdit = room.publicAccess === "edit";
    }
  });
}

async function attachCollabServer(httpServer) {
  const [Y, syncProtocol, awarenessProtocol, encoding, decoding] = await Promise.all([
    import("yjs"),
    import("y-protocols/sync"),
    import("y-protocols/awareness"),
    import("lib0/encoding"),
    import("lib0/decoding"),
  ]);

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_PAYLOAD_BYTES,
  });

  async function persistRoom(roomId, doc) {
    try {
      await Workspace.findByIdAndUpdate(roomId, {
        yjsState: Buffer.from(Y.encodeStateAsUpdate(doc)),
        html: normalizeLf(doc.getText("html").toString()),
        css: normalizeLf(doc.getText("css").toString()),
        javascript: normalizeLf(doc.getText("javascript").toString()),
      });
    } catch (err) {
      console.error("Failed to persist Yjs room:", err.message);
    }
  }

  function schedulePersist(roomId, room) {
    clearTimeout(room.saveTimer);
    room.saveTimer = setTimeout(() => persistRoom(roomId, room.doc), PERSIST_DEBOUNCE_MS);
  }

  function getOrCreateRoom(roomId, workspace) {
    if (rooms.has(roomId)) return rooms.get(roomId);

    const doc = new Y.Doc();
    const savedState = toUint8Array(workspace.yjsState);
    const publicAccess = workspace.publicAccess === "view" ? "view" : "edit";

    if (savedState && savedState.length > 0) {
      Y.applyUpdate(doc, savedState);
      if (stripCrInDoc(doc)) persistRoom(roomId, doc);
    } else {
      doc.transact(() => {
        if (workspace.html) doc.getText("html").insert(0, normalizeLf(workspace.html));
        if (workspace.css) doc.getText("css").insert(0, normalizeLf(workspace.css));
        if (workspace.javascript) {
          doc.getText("javascript").insert(0, normalizeLf(workspace.javascript));
        }
      });
      persistRoom(roomId, doc);
    }

    const meta = doc.getMap("meta");
    if (meta.get("publicAccess") !== publicAccess) {
      meta.set("publicAccess", publicAccess);
    }

    const awareness = new awarenessProtocol.Awareness(doc);
    awareness.setLocalState(null);

    const room = {
      doc,
      awareness,
      conns: new Map(),
      saveTimer: null,
      isPublic: Boolean(workspace.isPublic),
      publicAccess,
    };

    doc.on("update", (update, origin) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const message = encoding.toUint8Array(encoder);

      room.conns.forEach((_, client) => {
        if (client !== origin) send(client, message);
      });

      schedulePersist(roomId, room);

      if (origin !== NORMALIZE_ORIGIN) {
        stripCrInDoc(doc);
      }
    });

    awareness.on("update", ({ added, updated, removed }, origin) => {
      const changed = added.concat(updated, removed).filter((id) => id !== doc.clientID);
      if (changed.length === 0) return;

      if (origin && room.conns.has(origin)) {
        const controlled = room.conns.get(origin);
        added.forEach((id) => {
          if (id !== doc.clientID) controlled.add(id);
        });
        removed.forEach((id) => controlled.delete(id));
      }

      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        encoder,
        awarenessProtocol.encodeAwarenessUpdate(awareness, changed)
      );
      const message = encoding.toUint8Array(encoder);

      room.conns.forEach((_, client) => {
        if (client !== origin) send(client, message);
      });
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
      clearTimeout(room.saveTimer);
      persistRoom(roomId, room.doc).finally(() => {
        if (room.conns.size === 0 && rooms.get(roomId) === room) {
          room.awareness.destroy();
          room.doc.destroy();
          rooms.delete(roomId);
        }
      });
    }
  }

  wss.on("connection", (ws, _req, { roomId, workspace, isOwner, canEdit }) => {
    const room = getOrCreateRoom(roomId, workspace);
    ws.isOwner = isOwner;
    ws.canEdit = canEdit;
    ws.isAlive = true;
    room.conns.set(ws, new Set());

    ws.on("pong", () => {
      ws.isAlive = true;
    });

    const syncEncoder = encoding.createEncoder();
    encoding.writeVarUint(syncEncoder, MSG_SYNC);
    syncProtocol.writeSyncStep1(syncEncoder, room.doc);
    send(ws, encoding.toUint8Array(syncEncoder));

    const clientIds = Array.from(room.awareness.getStates().keys()).filter(
      (id) => id !== room.doc.clientID
    );
    if (clientIds.length > 0) {
      const awarenessEncoder = encoding.createEncoder();
      encoding.writeVarUint(awarenessEncoder, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        awarenessEncoder,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, clientIds)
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
          if (ws.canEdit) {
            syncProtocol.readSyncMessage(decoder, encoder, room.doc, ws);
          } else {
            const syncType = decoding.readVarUint(decoder);
            if (syncType === syncProtocol.messageYjsSyncStep1) {
              syncProtocol.readSyncStep1(decoder, encoder, room.doc);
            }
          }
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
      const isOwner = Boolean(workspace && String(workspace.userId) === String(userId));

      if (!workspace || (!workspace.isPublic && !isOwner)) {
        socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
        return socket.destroy();
      }

      const canEdit = isOwner || workspace.publicAccess !== "view";
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req, { roomId, workspace, isOwner, canEdit });
      });
    } catch {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
    }
  });

  async function flushAndClose() {
    clearInterval(heartbeat);

    const flushTasks = [];
    rooms.forEach((room, roomId) => {
      clearTimeout(room.saveTimer);
      room.conns.forEach((_, client) => {
        if (client.readyState === WebSocket.OPEN) {
          client.close(1001, "Server restarting");
        }
      });
      room.conns.clear();
      flushTasks.push(
        persistRoom(roomId, room.doc).finally(() => {
          room.awareness.destroy();
          room.doc.destroy();
        })
      );
    });

    await Promise.allSettled(flushTasks);
    rooms.clear();

    await new Promise((resolve) => wss.close(() => resolve()));
  }

  return { flushAndClose };
}

module.exports = { attachCollabServer, syncRoomAccess };