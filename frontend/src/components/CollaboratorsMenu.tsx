import { useEffect, useRef, useState } from "react";
import type { PeerInfo } from "../hooks/usePeerPresence";
import type { PublicAccess } from "../utils/workspaceApi";

interface CollaboratorsMenuProps {
  peers: PeerInfo[];
  isConnected: boolean;
  isPublic: boolean;
  isOwner: boolean;
  publicAccess: PublicAccess;
  onToggleAccess?: () => void;
}

export function CollaboratorsMenu({
  peers,
  isConnected,
  isPublic,
  isOwner,
  publicAccess,
  onToggleAccess,
}: CollaboratorsMenuProps) {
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
  const guestLabel = publicAccess === "edit" ? "Can Edit" : "View Only";

  const getPeerRole = (peer: PeerInfo) => {
    if (peer.isSelf && isOwner) return "Owner";
    if (!isPublic) return "Owner";
    return publicAccess === "edit" ? "Can edit" : "View only";
  };

  return (
    <div className="collab-group" ref={menuRef}>
      <button
        type="button"
        className={`sync-pill sync-pill-btn ${open ? "is-open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="menu"
        title="Connected collaborators and room permissions"
      >
        <span className={`sync-dot ${isConnected ? "is-live" : "is-reconnecting"}`} />
        <span>{isConnected ? `${liveCount} live` : "Reconnecting"}</span>
        <svg className="sync-caret" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isPublic && isOwner && onToggleAccess && (
        <button
          type="button"
          className={`perm-pill is-interactive ${publicAccess === "view" ? "is-view" : ""}`}
          onClick={onToggleAccess}
          title="Click to toggle guest editing permission"
        >
          <span>Guests: {guestLabel}</span>
        </button>
      )}

      {!isOwner && (
        <span className={`perm-pill ${publicAccess === "view" ? "is-view" : ""}`}>
          {guestLabel}
        </span>
      )}

      {open && (
        <div className="collab-popover" role="menu">
          <div className="collab-popover-header">
            <span>Collaborators ({peers.length})</span>
            <span className="collab-status-txt">{isConnected ? "Live" : "Syncing"}</span>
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
                  <span className="collab-name">
                    {peer.name}
                    {peer.isSelf && <span className="collab-self-tag"> (you)</span>}
                  </span>
                  <span className="collab-role-badge">{getPeerRole(peer)}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="collab-popover-footer">
            <div className="collab-access-meta">
              <span className="collab-access-label">Room Access</span>
              <span className="collab-access-val">
                {!isPublic ? "Private" : `Public · ${guestLabel}`}
              </span>
            </div>
            {isPublic && isOwner && onToggleAccess && (
              <button
                type="button"
                className="collab-toggle-btn"
                onClick={onToggleAccess}
              >
                {publicAccess === "edit" ? "Set View Only" : "Allow Edit"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}