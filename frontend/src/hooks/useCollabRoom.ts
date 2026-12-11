import { useEffect, useRef, useState } from "react";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { API_BASE_URL as API_BASE, type Lang, type UserProfile } from "../utils/constants";

const WS_BASE = API_BASE.replace(/^http/, "ws") + "/collab";

export function useCollabRoom(
  roomId: string | null,
  token: string | null,
  _user: UserProfile | null,
  onRemoteCodeChange: (lang: Lang, value: string) => void
) {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [provider, setProvider] = useState<WebsocketProvider | null>(null);
  const [status, setStatus] = useState<"connecting" | "connected" | "disconnected">("disconnected");
  const [synced, setSynced] = useState(false);

  const onRemoteCodeChangeRef = useRef(onRemoteCodeChange);
  onRemoteCodeChangeRef.current = onRemoteCodeChange;

  useEffect(() => {
    if (!roomId || !token) return;

    const ydoc = new Y.Doc();
    const wsProvider = new WebsocketProvider(WS_BASE, roomId, ydoc, {
      params: { token },
    });

    const onStatus = (e: { status: "connecting" | "connected" | "disconnected" }) => {
      setStatus(e.status);
    };
    const onSync = (isSynced: boolean) => {
      if (isSynced) setSynced(true);
    };
    const handlePageUnload = () => {
      wsProvider.awareness.setLocalState(null);
    };

    window.addEventListener("beforeunload", handlePageUnload);
    window.addEventListener("pagehide", handlePageUnload);
    wsProvider.on("status", onStatus);
    wsProvider.on("sync", onSync);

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
      wsProvider.off("sync", onSync);
      wsProvider.awareness.setLocalState(null);
      wsProvider.destroy();
      ydoc.destroy();
      setDoc(null);
      setProvider(null);
      setSynced(false);
      setStatus("disconnected");
    };
  }, [roomId, token]);

  return { doc, provider, status, synced };
}