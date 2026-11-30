import { useEffect, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import type { Lang, UserProfile } from "../utils/constants";

export interface PeerUser {
  clientId: number;
  name: string;
  color: string;
}

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";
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

  useEffect(() => {
    if (!roomId || !token) return;

    const ydoc = new Y.Doc();
    const wsProvider = new WebsocketProvider(WS_BASE, roomId, ydoc, {
      params: { token },
    });

    const displayName = user?.email?.split("@")[0] || "Collaborator";
    wsProvider.awareness.setLocalStateField("user", {
      name: displayName,
      color: pickColor(user?.email || displayName),
    });

    const updatePeers = () => {
      const list: PeerUser[] = [];
      wsProvider.awareness.getStates().forEach((state, clientId) => {
        if (state.user) list.push({ clientId, ...state.user });
      });
      setPeers(list);
    };

    const onStatus = (e: { status: "connecting" | "connected" | "disconnected" }) => {
      setStatus(e.status);
    };

    wsProvider.on("status", onStatus);
    wsProvider.awareness.on("change", updatePeers);
    updatePeers();

    const langs: Lang[] = ["html", "css", "javascript"];
    const observers = langs.map((lang) => {
      const yText = ydoc.getText(lang);
      const observer = () => onRemoteCodeChange(lang, yText.toString());
      yText.observe(observer);
      return { yText, observer };
    });

    setDoc(ydoc);
    setProvider(wsProvider);

    return () => {
      observers.forEach(({ yText, observer }) => yText.unobserve(observer));
      wsProvider.off("status", onStatus);
      wsProvider.awareness.off("change", updatePeers);
      wsProvider.destroy();
      ydoc.destroy();
      setDoc(null);
      setProvider(null);
      setPeers([]);
      setStatus("disconnected");
    };
  }, [roomId, token, user?.email]);

  return { doc, provider, status, peers };
}