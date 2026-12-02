import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import AuthScreen from "./components/AuthScreen";
import Dashboard from "./components/Dashboard";
import EditorCard from "./components/EditorCard";
import { CollaboratorsMenu } from "./components/CollaboratorsMenu";
import { useCollabRoom } from "./hooks/useCollabRoom";
import { usePeerPresence } from "./hooks/usePeerPresence";
import {
  EDITORS,
  DEFAULT_HTML,
  DEFAULT_CSS,
  DEFAULT_JS,
  type Lang,
  type LayoutMode,
  type UserProfile,
} from "./utils/constants";
import { getProject, updateProject, type PublicAccess } from "./utils/workspaceApi";

type Weights = [number, number, number];
type SaveStatus = "idle" | "saving" | "saved" | "error";

const DEFAULT_CODE: Record<Lang, string> = {
  html: DEFAULT_HTML,
  css: DEFAULT_CSS,
  javascript: DEFAULT_JS,
};

const LAYOUTS: LayoutMode[] = ["stack-left", "row-top", "grid-2x2", "full-preview"];
const SAVE_LABELS: Record<SaveStatus, string> = {
  idle: "Save",
  saving: "Saving...",
  saved: "Saved",
  error: "Retry Save",
};

const IS_MAC = /Mac/i.test(navigator.platform);
const clamp = (val: number, min: number, max: number) => Math.min(max, Math.max(min, val));

function getStoredUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem("syncora_user");
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem("syncora_user");
    return null;
  }
}

function buildDocument({ html, css, javascript }: Record<Lang, string>): string {
  const safeJs = javascript.replace(/<\/script/gi, "<\\/script");
  return `<!DOCTYPE html>
<html>
<head><style>${css}</style></head>
<body>
${html}
<script>try { ${safeJs} } catch (err) { console.error(err); }</script>
</body>
</html>`;
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem("syncora_token"));
  const [user, setUser] = useState<UserProfile | null>(getStoredUser);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("room") || localStorage.getItem("syncora_active_project")
  );

  const [projectTitle, setProjectTitle] = useState("Untitled Project");
  const [isPublic, setIsPublic] = useState(false);
  const [publicAccess, setPublicAccess] = useState<PublicAccess>("edit");
  const [isOwner, setIsOwner] = useState(true);
  const [copied, setCopied] = useState(false);

  const [code, setCode] = useState(DEFAULT_CODE);
  const [srcDoc, setSrcDoc] = useState(() => buildDocument(DEFAULT_CODE));
  const [layout, setLayout] = useState<LayoutMode>("stack-left");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [viewMenuOpen, setViewMenuOpen] = useState(false);

  const [splitRatio, setSplitRatio] = useState(40);
  const [quadRowRatio, setQuadRowRatio] = useState(50);
  const [weights, setWeights] = useState<Weights>([33.33, 33.33, 33.34]);
  const [dragging, setDragging] = useState(false);

  const workRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<HTMLDivElement>(null);

  const isReadOnly = !isOwner && publicAccess === "view";

  const onRemoteCode = useCallback((lang: Lang, value: string) => {
    setCode((prev) => (prev[lang] === value ? prev : { ...prev, [lang]: value }));
  }, []);

  const { doc, provider, status } = useCollabRoom(activeProjectId, token, user, onRemoteCode);
  const peers = usePeerPresence(provider?.awareness, user?.email?.split("@")[0]);

  useEffect(() => {
    if (!doc) return;
    const meta = doc.getMap<string>("meta");
    const syncMeta = () => {
      const access = meta.get("publicAccess");
      if (access === "edit" || access === "view") setPublicAccess(access);
    };
    syncMeta();
    meta.observe(syncMeta);
    return () => meta.unobserve(syncMeta);
  }, [doc]);

  const clearActiveRoom = () => {
    localStorage.removeItem("syncora_active_project");
    window.history.replaceState({}, "", window.location.pathname);
    setActiveProjectId(null);
    setSaveStatus("idle");
  };

  const handleAuth = (newToken: string, profile: UserProfile) => {
    localStorage.setItem("syncora_token", newToken);
    localStorage.setItem("syncora_user", JSON.stringify(profile));
    setToken(newToken);
    setUser(profile);
  };

  const handleOpenProject = (id: string) => {
    localStorage.setItem("syncora_active_project", id);
    setActiveProjectId(id);
    setSaveStatus("idle");
  };

  const handleSignOut = () => {
    localStorage.removeItem("syncora_token");
    localStorage.removeItem("syncora_user");
    clearActiveRoom();
    setToken(null);
    setUser(null);
    setCode(DEFAULT_CODE);
    setSrcDoc(buildDocument(DEFAULT_CODE));
  };

  const handleCopyLink = () => {
    if (!activeProjectId) return;
    navigator.clipboard.writeText(`${window.location.origin}?room=${activeProjectId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleToggleAccess = async () => {
    if (!token || !activeProjectId || !isOwner) return;
    const prev = publicAccess;
    const next: PublicAccess = prev === "edit" ? "view" : "edit";
    setPublicAccess(next);
    try {
      await updateProject(token, activeProjectId, { publicAccess: next });
    } catch {
      setPublicAccess(prev);
    }
  };

  const run = useCallback(() => setSrcDoc(buildDocument(code)), [code]);

  const resetCode = () => {
    if (isReadOnly) return;
    doc?.transact(() => {
      EDITORS.forEach(({ id }) => {
        const yText = doc.getText(id);
        yText.delete(0, yText.length);
        yText.insert(0, DEFAULT_CODE[id]);
      });
    });
    setCode(DEFAULT_CODE);
    setSrcDoc(buildDocument(DEFAULT_CODE));
    setSaveStatus("idle");
  };

  const handleSave = async () => {
    if (!token || !activeProjectId || !isOwner || saveStatus === "saving") return;
    setSaveStatus("saving");
    try {
      await updateProject(token, activeProjectId, {
        title: projectTitle,
        ...code,
        layout,
        isPublic,
        publicAccess,
      });
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
    }
  };

  useEffect(() => {
    if (!token || !activeProjectId) return;
    let active = true;

    getProject(token, activeProjectId)
      .then(({ workspace, isOwner: owner }) => {
        if (!active) return;
        const nextCode: Record<Lang, string> = {
          html: workspace.html ?? DEFAULT_HTML,
          css: workspace.css ?? DEFAULT_CSS,
          javascript: workspace.javascript ?? DEFAULT_JS,
        };
        setProjectTitle(workspace.title || "Untitled Project");
        setIsPublic(Boolean(workspace.isPublic));
        setPublicAccess(workspace.publicAccess === "view" ? "view" : "edit");
        setIsOwner(owner);
        setCode(nextCode);
        setSrcDoc(buildDocument(nextCode));
        if (workspace.layout && LAYOUTS.includes(workspace.layout)) setLayout(workspace.layout);
      })
      .catch(() => active && clearActiveRoom());

    return () => {
      active = false;
    };
  }, [token, activeProjectId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        run();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [run]);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) setViewMenuOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  const startDrag = (e: React.PointerEvent, onMove: (ev: PointerEvent) => void) => {
    e.preventDefault();
    setDragging(true);
    const onUp = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const resizeMain = (e: React.PointerEvent, dir: "h" | "v") => {
    const rect = workRef.current?.getBoundingClientRect();
    if (!rect) return;
    startDrag(e, (ev) => {
      const raw =
        dir === "h"
          ? ((ev.clientX - rect.left) / rect.width) * 100
          : ((ev.clientY - rect.top) / rect.height) * 100;
      const pct = clamp(raw, 15, 85);
      dir === "v" && layout === "grid-2x2" ? setQuadRowRatio(pct) : setSplitRatio(pct);
    });
  };

  const resizeBox = (e: React.PointerEvent, idx: number, dir: "v" | "h") => {
    const rect = stackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const total = dir === "v" ? rect.height : rect.width;
    const start = dir === "v" ? e.clientY : e.clientX;
    const base = [...weights] as Weights;

    startDrag(e, (ev) => {
      const diff = (((dir === "v" ? ev.clientY : ev.clientX) - start) / total) * 100;
      const sum = base[idx] + base[idx + 1];
      const next = [...base] as Weights;
      next[idx] = clamp(base[idx] + diff, 10, sum - 10);
      next[idx + 1] = sum - next[idx];
      setWeights(next);
    });
  };

  const expandBox = (idx: number) => {
    const next: Weights = [12, 12, 12];
    next[idx] = 76;
    setWeights(next);
  };

  const minimizeBox = (idx: number) => {
    const freed = weights[idx] - 10;
    if (freed <= 0) return;
    const next = [...weights] as Weights;
    next[idx] = 10;
    next[(idx + 1) % 3] += freed / 2;
    next[(idx + 2) % 3] += freed / 2;
    setWeights(next);
  };

  const resetSizes = () => {
    setSplitRatio(layout === "row-top" ? 50 : 40);
    setQuadRowRatio(50);
    setWeights([33.33, 33.33, 33.34]);
  };

  if (!token) return <AuthScreen onAuthenticated={handleAuth} />;
  if (!activeProjectId) {
    return (
      <Dashboard
        token={token}
        user={user}
        onOpenProject={handleOpenProject}
        onSignOut={handleSignOut}
      />
    );
  }

  const editor = (idx: number) => {
    const cfg = EDITORS[idx];
    return (
      <EditorCard
        config={cfg}
        value={code[cfg.id]}
        yText={doc?.getText(cfg.id)}
        awareness={provider?.awareness}
        readOnly={isReadOnly}
        onChange={(v) => {
          setCode((prev) => ({ ...prev, [cfg.id]: v }));
          setSaveStatus("idle");
        }}
        onExpand={() => expandBox(idx)}
        onMinimize={() => minimizeBox(idx)}
      />
    );
  };

  const preview = (
    <div className="preview-container">
      <iframe
        title="preview"
        className="frame"
        style={{ pointerEvents: dragging ? "none" : "auto" }}
        srcDoc={srcDoc}
        sandbox="allow-scripts allow-modals"
      />
    </div>
  );

  const isRowTop = layout === "row-top";
  const gridLeft = { width: `${splitRatio}%`, height: "100%", minWidth: 0, overflow: "hidden" };
  const gridRight = { minWidth: 0, overflow: "hidden" };

  return (
    <div className={`app ${dragging ? "no-select" : ""}`}>
      <nav className="topnav">
        <div className="d-flex align-items-center gap-3">
          <button className="tool-btn" onClick={clearActiveRoom} title="Back to Projects">
            ← Projects
          </button>
          <div className="brand-group d-flex align-items-center gap-2">
            <svg className="nav-logo" viewBox="0 0 24 24" width="22" height="22">
              <rect width="24" height="24" rx="4" fill="#fafafa" />
              <path d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5" stroke="#09090b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill="#09090b" />
            </svg>
            <span className="brand">{projectTitle}</span>
          </div>
          <span className="user-chip">{isPublic ? "Public" : "Private"}</span>
          {isPublic && isOwner && (
            <button
              className={`tool-btn access-toggle ${publicAccess === "view" ? "is-view" : ""}`}
              onClick={handleToggleAccess}
              title="Toggle guest editing permission"
            >
              {publicAccess === "edit" ? "Guests: Can Edit" : "Guests: View Only"}
            </button>
          )}
          {isReadOnly && <span className="user-chip readonly-chip">View Only</span>}
          <CollaboratorsMenu peers={peers} isConnected={status === "connected"} />
        </div>

        <div className="d-flex align-items-center gap-3">
          <button className="tool-btn" onClick={handleCopyLink} title="Copy shareable room link">
            {copied ? "Link Copied ✓" : "Share"}
          </button>

          <div className="position-relative" ref={dropRef}>
            <button className="tool-btn" onClick={() => setViewMenuOpen((v) => !v)}>
              Change View
            </button>
            {viewMenuOpen && (
              <div className="popover-box">
                <div className="pop-title">Layout Options</div>
                <div className="pop-grid">
                  {LAYOUTS.map((m) => (
                    <button
                      key={m}
                      className={`pop-opt ${layout === m ? "active" : ""}`}
                      onClick={() => {
                        setLayout(m);
                        setViewMenuOpen(false);
                        setSaveStatus("idle");
                      }}
                    >
                      {m.replace("-", " ").toUpperCase()}
                    </button>
                  ))}
                </div>
                <button className="reset-link" onClick={resetSizes}>
                  Reset Sizes
                </button>
              </div>
            )}
          </div>

          <div className="d-flex align-items-center gap-2">
            <span className="shortcut">{IS_MAC ? "⌘" : "Ctrl"} + Enter</span>
            {!isReadOnly && (
              <button className="tool-btn" onClick={resetCode} title="Reset code to default">
                Reset
              </button>
            )}
            {isOwner && (
              <button className="tool-btn" onClick={handleSave} disabled={saveStatus === "saving"}>
                {SAVE_LABELS[saveStatus]}
              </button>
            )}
          </div>

          <button className="run-btn" onClick={run}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor">
              <path d="M5 3l14 9-14 9V3z" />
            </svg>
            Run
          </button>

          <button className="tool-btn signout" onClick={handleSignOut}>
            Sign out
          </button>
        </div>
      </nav>

      <main ref={workRef} className={`workspace layout-${layout}`}>
        {(layout === "stack-left" || isRowTop) && (
          <>
            <div
              ref={stackRef}
              className={isRowTop ? "stack-h" : "stack-v"}
              style={isRowTop ? { height: `${splitRatio}%` } : { width: `${splitRatio}%` }}
            >
              {EDITORS.map((cfg, idx) => (
                <div
                  key={cfg.id}
                  className={isRowTop ? "flex-pane-h" : "flex-pane"}
                  style={{ flex: `${weights[idx]} 1 0%` }}
                >
                  {editor(idx)}
                  {idx < 2 && (
                    <div
                      className={isRowTop ? "drag-v" : "drag-h"}
                      onPointerDown={(e) => resizeBox(e, idx, isRowTop ? "h" : "v")}
                    />
                  )}
                </div>
              ))}
            </div>
            <div
              className={isRowTop ? "drag-h" : "drag-v"}
              onPointerDown={(e) => resizeMain(e, isRowTop ? "v" : "h")}
            />
            <div className="pane-right">{preview}</div>
          </>
        )}

        {layout === "grid-2x2" && (
          <div className="w-100 h-100 d-flex flex-column overflow-hidden">
            <div className="d-flex w-100" style={{ height: `${quadRowRatio}%`, minHeight: 0 }}>
              <div style={gridLeft}>{editor(0)}</div>
              <div className="drag-v" onPointerDown={(e) => resizeMain(e, "h")} />
              <div className="flex-grow-1 h-100" style={gridRight}>{editor(1)}</div>
            </div>
            <div className="drag-h" onPointerDown={(e) => resizeMain(e, "v")} />
            <div className="d-flex flex-grow-1 w-100" style={{ minHeight: 0 }}>
              <div style={gridLeft}>{editor(2)}</div>
              <div className="drag-v" onPointerDown={(e) => resizeMain(e, "h")} />
              <div className="flex-grow-1 h-100" style={gridRight}>{preview}</div>
            </div>
          </div>
        )}

        {layout === "full-preview" && <div className="w-100 h-100">{preview}</div>}
      </main>
    </div>
  );
}