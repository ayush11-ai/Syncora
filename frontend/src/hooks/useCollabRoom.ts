import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { API_BASE_URL as API_BASE, type Lang, type UserProfile } from "../utils/constants";

export interface PeerUser {
  clientId: number;
  name: string;
  color: string;
}

const WS_BASE = API_BASE.replace(/^http/, "ws") + "/collab";
const COLORS = ["#38bdf8", "#a78bfa", "#34d399", "#fbbf24", "#fb7185", "#f97316"];

function pickColor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = seed.charCodeAt(i) + ((hash << 5) - hash);
  return COLORS[Math.abs(hash) % COLORS.length];
}

export function useCollabRoom(
  roomId: string | null,
  token: string | null,
  user: UserProfile | null,
  onRemoteCodeChange: (lang: Lang, value: string) => void
) {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected">("disconnected");
  const [peers, setPeers] = useState<PeerUser[]>([]);

  const onRemoteCodeChangeRef = useRef(onRemoteCodeChange);
  onRemoteCodeChangeRef.current = onRemoteCodeChange;

  const userRef = useRef(user);
  userRef.current = user;

  useEffect(() => {
    if (!roomId || !token) return;

    const ydoc = new Y.Doc();
    const wsProvider = new WebsocketProvider(WS_BASE, roomId, ydoc, {
      params: { token },
    });

    const initialEmail = userRef.current?.email;
    const displayName = initialEmail?.split("@")[0] || "Collaborator";
    wsProvider.awareness.setLocalStateField("user", {
      name: displayName,
      color: pickColor(initialEmail || displayName),
    });

    const updatePeers = () => {
      const list: PeerUser[] = [];
      wsProvider.awareness.getStates().forEach((state, clientId) => {
        if (state?.user && typeof state.user.name === "string") {
          list.push({ clientId, name: state.user.name, color: state.user.color });
        }
      });
      setPeers(list);
    };

    const onStatus = (e: { status: "connecting" | "connected" | "disconnected" }) => {
      setStatus(e.status);
    };

    const handlePageUnload = () => {
      wsProvider.awareness.setLocalState(null);
    };

    window.addEventListener("beforeunload", handlePageUnload);
    window.addEventListener("pagehide", handlePageUnload);

    wsProvider.on("status", onStatus);
    wsProvider.awareness.on("change", updatePeers);
    updatePeers();

    const langs: Lang[] = ["html", "css", "javascript"];
    const observers = langs.map((lang) => {
      const yText = ydoc.getText(lang);
      const observer = () => onRemoteCodeChangeRef.current(lang, yText.toString());
      yText.observe(observer);
      return { yText, observer };
    });

    setDoc(ydoc);
    setProvider(wsProvider);

    return () => {
      window.removeEventListener("beforeunload", handlePageUnload);
      window.removeEventListener("pagehide", handlePageUnload);
      observers.forEach(({ yText, observer }) => yText.unobserve(observer));
      wsProvider.off("status", onStatus);
      wsProvider.awareness.off("change", updatePeers);
      wsProvider.awareness.setLocalState(null);
      wsProvider.destroy();
      ydoc.destroy();
      setDoc(null);
      setProvider(null);
      setPeers([]);
      setStatus("disconnected");
    };
  }, [roomId, token]);

  useEffect(() => {
    if (!provider || !user?.email) return;
    const displayName = user.email.split("@")[0];
    provider.awareness.setLocalStateField("user", {
      name: displayName,
      color: pickColor(user.email),
    });
  }, [provider, user?.email]);

  return { doc, provider, status, peers };
}