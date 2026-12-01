import { useEffect, useState } from "react";
import type { WebsocketProvider } from "y-websocket";

type AwarenessLike = WebsocketProvider["awareness"];

export interface PeerInfo {
  clientId: number;
  name: string;
  color: string;
  isSelf: boolean;
}

const CURSOR_COLORS = [
  "#38bdf8",
  "#34d399",
  "#f472b6",
  "#fbbf24",
  "#a78bfa",
  "#fb7185",
  "#2dd4bf",
  "#fb923c",
];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const STYLE_TAG_ID = "syncora-remote-cursors";

function pickColor(clientId: number): string {
  return CURSOR_COLORS[Math.abs(clientId) % CURSOR_COLORS.length];
}

function safeColor(color: unknown, fallback: string): string {
  return typeof color === "string" && HEX_COLOR_RE.test(color) ? color : fallback;
}

function escapeCssContent(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ");
}

export function usePeerPresence(
  awareness: AwarenessLike | null | undefined,
  localName?: string | null
): PeerInfo[] {
  const [peers, setPeers] = useState<PeerInfo[]>([]);

  useEffect(() => {
    if (!awareness) {
      setPeers([]);
      document.getElementById(STYLE_TAG_ID)?.remove();
      return;
    }

    const displayName = (localName || "Anonymous").trim().slice(0, 24) || "Anonymous";
    awareness.setLocalStateField("user", {
      name: displayName,
      color: pickColor(awareness.clientID),
    });

    let styleEl = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = STYLE_TAG_ID;
      document.head.appendChild(styleEl);
    }

    const syncPresence = () => {
      const nextPeers: PeerInfo[] = [];
      const cssRules: string[] = [];

      awareness.getStates().forEach((state, clientId) => {
        const user = state?.user as { name?: string; color?: string } | undefined;
        const name = (user?.name || "Guest").trim().slice(0, 24) || "Guest";
        const color = safeColor(user?.color, pickColor(clientId));
        const isSelf = clientId === awareness.clientID;

        nextPeers.push({ clientId, name, color, isSelf });

        if (!isSelf) {
          cssRules.push(
            `.yRemoteSelection-${clientId} { background-color: ${color}33; }`,
            `.yRemoteSelectionHead-${clientId} { border-left-color: ${color}; }`,
            `.yRemoteSelectionHead-${clientId}::after { content: "${escapeCssContent(name)}"; background-color: ${color}; }`
          );
        }
      });

      nextPeers.sort(
        (a, b) => Number(b.isSelf) - Number(a.isSelf) || a.name.localeCompare(b.name)
      );

      if (styleEl) styleEl.textContent = cssRules.join("\n");
      setPeers(nextPeers);
    };

    syncPresence();
    awareness.on("change", syncPresence);

    return () => {
      awareness.off("change", syncPresence);
      document.getElementById(STYLE_TAG_ID)?.remove();
    };
  }, [awareness, localName]);

  return peers;
}