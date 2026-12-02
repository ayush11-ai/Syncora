import { useEffect, useState } from "react";
import type { WebsocketProvider } from "y-websocket";

type AwarenessLike = WebsocketProvider["awareness"];
type AwarenessChanges = { added: number[]; updated: number[]; removed: number[] };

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

const LABEL_SLOTS = [
  "top: -15px; border-radius: 3px 3px 3px 0;",
  "top: 100%; border-radius: 0 3px 3px 3px;",
  "top: calc(100% + 16px); border-radius: 3px;",
  "top: calc(100% + 32px); border-radius: 3px;",
];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const STYLE_TAG_ID = "syncora-remote-cursors";

const pickColor = (id: number) => CURSOR_COLORS[Math.abs(id) % CURSOR_COLORS.length];
const safeColor = (color: unknown, fallback: string) =>
  typeof color === "string" && HEX_COLOR_RE.test(color) ? color : fallback;
const escapeCss = (val: string) =>
  val.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/[\r\n]+/g, " ");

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

    const activeOrder: number[] = [];

    const syncPresence = (changes?: AwarenessChanges) => {
      changes?.removed.forEach((id) => {
        const idx = activeOrder.indexOf(id);
        if (idx !== -1) activeOrder.splice(idx, 1);
      });
      [...(changes?.added ?? []), ...(changes?.updated ?? [])].forEach((id) => {
        if (id === awareness.clientID) return;
        const idx = activeOrder.indexOf(id);
        if (idx !== -1) activeOrder.splice(idx, 1);
        activeOrder.push(id);
      });

      const nextPeers: PeerInfo[] = [];
      awareness.getStates().forEach((state, clientId) => {
        const user = state?.user as { name?: string; color?: string } | undefined;
        const name = (user?.name || "Guest").trim().slice(0, 24) || "Guest";
        const color = safeColor(user?.color, pickColor(clientId));
        nextPeers.push({ clientId, name, color, isSelf: clientId === awareness.clientID });
      });

      const remotePeers = nextPeers
        .filter((p) => !p.isSelf)
        .sort((a, b) => a.clientId - b.clientId);

      const cssRules = remotePeers.flatMap((peer, idx) => {
        const slot = LABEL_SLOTS[idx % LABEL_SLOTS.length];
        const z = 20 + Math.min(20, activeOrder.indexOf(peer.clientId) + 1);
        return [
          `.yRemoteSelection-${peer.clientId} { background-color: ${peer.color}33; }`,
          `.yRemoteSelectionHead-${peer.clientId} { border-left-color: ${peer.color}; }`,
          `.yRemoteSelectionHead-${peer.clientId}::after { content: "${escapeCss(peer.name)}"; background-color: ${peer.color}; ${slot} z-index: ${z}; }`,
        ];
      });

      nextPeers.sort(
        (a, b) => Number(b.isSelf) - Number(a.isSelf) || a.name.localeCompare(b.name)
      );

      if (styleEl) styleEl.textContent = cssRules.join("\n");
      setPeers((prev) =>
        prev.length === nextPeers.length &&
        prev.every(
          (p, i) =>
            p.clientId === nextPeers[i].clientId &&
            p.name === nextPeers[i].name &&
            p.color === nextPeers[i].color
        )
          ? prev
          : nextPeers
      );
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