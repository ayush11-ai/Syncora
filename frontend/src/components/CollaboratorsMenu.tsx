import { useEffect, useRef, useState } from "react";
import type { PeerInfo } from "../hooks/usePeerPresence";

interface CollaboratorsMenuProps {
  peers: PeerInfo[];
  isConnected: boolean;
}

export function CollaboratorsMenu({ peers, isConnected }: CollaboratorsMenuProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const liveCount = peers.length || 1;

  return (
    <div className="collab-menu" ref={menuRef}>
      <button
        type="button"
        className="sync-pill sync-pill-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="true"
      >
        <span className={`sync-dot ${isConnected ? "is-live" : "is-reconnecting"}`} />
        <span>{isConnected ? `${liveCount} live` : "Reconnecting..."}</span>
        <span className="sync-caret">▾</span>
      </button>

      {open && (
        <div className="collab-popover" role="menu">
          <div className="collab-popover-header">
            Collaborators ({peers.length})
          </div>
          {peers.length === 0 ? (
            <div className="collab-empty">Connecting to room...</div>
          ) : (
            <ul className="collab-list">
              {peers.map((peer) => (
                <li key={peer.clientId} className="collab-item">
                  <span
                    className="collab-color-dot"
                    style={{ backgroundColor: peer.color }}
                  />
                  <span className="collab-name">{peer.name}</span>
                  {peer.isSelf && <span className="collab-you-badge">You</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}