import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import "./App.css";
import { useIsMobile } from "./hooks/useIsMobile";
import AuthScreen from "./components/AuthScreen";
import Dashboard from "./components/Dashboard";
import OnboardingScreen from "./components/OnboardingScreen";
import EditorCard from "./components/EditorCard";
import ErrorBoundary from "./components/ErrorBoundary";
import ConsolePanel, { type ConsoleEntry, type ConsoleLevel } from "./components/ConsolePanel";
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
import { exportAsHtml, exportAsZip } from "./utils/exportProject";
import {
  AUTH_EXPIRED_EVENT,
  getProject,
  updateProject,
  type PublicAccess,
} from "./utils/workspaceApi";

type Weights = [number, number, number];
type SaveStatus = "idle" | "saving" | "saved" | "error";
type NavMenu = "more" | "account" | null;
type TransitionDir = "forward" | "backward";
type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

const DEFAULT_CODE: Record<Lang, string> = {
  html: DEFAULT_HTML,
  css: DEFAULT_CSS,
  javascript: DEFAULT_JS,
};

const LAYOUT_OPTIONS: { id: LayoutMode; label: string }[] = [
  { id: "stack-left", label: "Stack Left" },
  { id: "row-top", label: "Row Top" },
  { id: "grid-2x2", label: "Grid 2×2" },
  { id: "full-preview", label: "Full Preview" },
];

const LAYOUTS = LAYOUT_OPTIONS.map((l) => l.id);

const SAVE_LABELS: Record<SaveStatus, string> = {
  idle: "Save",
  saving: "Saving...",
  saved: "Saved",
  error: "Retry",
};

const CONSOLE_LEVELS = new Set<ConsoleLevel>(["log", "info", "warn", "error"]);
const MAX_CONSOLE_LOGS = 200;
const AUTO_RUN_DELAY_MS = 600;
const SUPPORTS_VIEW_TRANSITION =
  typeof document !== "undefined" &&
  typeof (document as ViewTransitionDoc).startViewTransition === "function";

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

function syncRoomUrl(roomId: string | null, mode: "push" | "replace" = "push") {
  const url = new URL(window.location.href);
  if (roomId) {
    url.searchParams.set("room", roomId);
  } else {
    url.searchParams.delete("room");
  }
  const next = `${url.pathname}${url.search}${url.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (next !== current) {
    window.history[mode === "push" ? "pushState" : "replaceState"]({ room: roomId }, "", next);
  }
}

const CONSOLE_BRIDGE = `<script>(function(){
  var send=function(type,args){window.parent.postMessage({source:"syncora-console",type:type,args:args},"*");};
  var fmt=function(v){
    if(v===null)return"null";
    if(v===undefined)return"undefined";
    if(typeof v==="string")return v;
    if(typeof v==="number"||typeof v==="boolean"||typeof v==="bigint"||typeof v==="symbol")return String(v);
    if(typeof v==="function")return"[Function"+(v.name?": "+v.name:"")+"]";
    if(v instanceof Error)return v.stack||v.name+": "+v.message;
    if(typeof Element!=="undefined"&&v instanceof Element)return"<"+v.tagName.toLowerCase()+(v.id?"#"+v.id:"")+">";
    try{
      var seen=new WeakSet();
      return JSON.stringify(v,function(_,val){
        if(typeof val==="bigint")return val.toString()+"n";
        if(typeof val==="function")return"[Function]";
        if(typeof val==="object"&&val!==null){
          if(seen.has(val))return"[Circular]";
          seen.add(val);
        }
        return val;
      },2);
    }catch(e){return String(v);}
  };
  ["log","info","warn","error"].forEach(function(m){
    var orig=console[m];
    console[m]=function(){
      var out=[];
      for(var i=0;i<arguments.length;i++)out.push(fmt(arguments[i]));
      send(m,out);
      if(orig)orig.apply(console,arguments);
    };
  });
  var origClear=console.clear;
  console.clear=function(){send("clear",[]);if(origClear)origClear.apply(console);};
  window.addEventListener("error",function(e){
    var msg=e.error?fmt(e.error):(e.message||"Runtime error");
    send("error",[e.lineno?msg+" (line "+e.lineno+")":msg]);
  });
  window.addEventListener("unhandledrejection",function(e){
    send("error",["Unhandled Promise rejection: "+fmt(e.reason)]);
  });
})();<\/script>`;

function buildDocument({ html, css, javascript }: Record<Lang, string>): string {
  const safeJs = javascript.replace(/<\/script/gi, "<\\/script");
  return `<!DOCTYPE html>
<html>
<head><style>${css}</style>${CONSOLE_BRIDGE}</head>
<body>
${html}
<script>try { ${safeJs} } catch (err) { console.error(err); }</script>
</body>
</html>`;
}

function formatTime(): string {
  return new Date().toLocaleTimeString([], {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function SyncoraApp() {
  const [token, setToken] = useState(() => localStorage.getItem("syncora_token"));
  const [user, setUser] = useState<UserProfile | null>(getStoredUser);
  const [onboarded, setOnboarded] = useState(
    () => localStorage.getItem("syncora_onboarded") === "true" || Boolean(localStorage.getItem("syncora_token"))
  );
  const [showTour, setShowTour] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(
    () => new URLSearchParams(window.location.search).get("room") || localStorage.getItem("syncora_active_project")
  );
  const [projectLoading, setProjectLoading] = useState(false);

  const [projectTitle, setProjectTitle] = useState("Untitled Project");
  const [isPublic, setIsPublic] = useState(false);
  const [publicAccess, setPublicAccess] = useState<PublicAccess>("edit");
  const [isOwner, setIsOwner] = useState(true);
  const [copied, setCopied] = useState(false);

  const [code, setCode] = useState(DEFAULT_CODE);
  const [srcDoc, setSrcDoc] = useState(() => buildDocument(DEFAULT_CODE));
  const [runKey, setRunKey] = useState(0);
  const [layout, setLayout] = useState<LayoutMode>("stack-left");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle");
  const [dirty, setDirty] = useState(false);
  const [openMenu, setOpenMenu] = useState<NavMenu>(null);

  const [consoleLogs, setConsoleLogs] = useState<ConsoleEntry[]>([]);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [autoRun, setAutoRun] = useState(
    () => localStorage.getItem("syncora_auto_run") === "true"
  );

  const [splitRatio, setSplitRatio] = useState(40);
  const [quadRowRatio, setQuadRowRatio] = useState(50);
  const [weights, setWeights] = useState<Weights>([33.33, 33.33, 33.34]);
  const [dragging, setDragging] = useState(false);

  const workRef = useRef<HTMLDivElement>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const nextLogId = useRef(1);
  const transitionIdRef = useRef(0);

  const isMobile = useIsMobile();
  const isReadOnly = (!isOwner && publicAccess === "view") || isMobile;

  const runTransition = useCallback((action: () => void, dir: TransitionDir = "forward") => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const startVT = (document as ViewTransitionDoc).startViewTransition?.bind(document);

    if (!startVT || reducedMotion) {
      action();
      return;
    }

    const id = ++transitionIdRef.current;
    document.documentElement.dataset.transition = dir;
    const transition = startVT(() => {
      flushSync(action);
    });

    transition.finished
      .catch(() => {})
      .finally(() => {
        if (transitionIdRef.current === id) {
          delete document.documentElement.dataset.transition;
        }
      });
  }, []);

  useEffect(() => {
    if (token) {
      localStorage.setItem("syncora_onboarded", "true");
      setOnboarded(true);
    }
  }, [token]);

  useEffect(() => {
    if (token && activeProjectId && !new URLSearchParams(window.location.search).get("room")) {
      syncRoomUrl(activeProjectId, "replace");
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onPopState = () => {
      const nextRoom = new URLSearchParams(window.location.search).get("room");
      runTransition(() => {
        if (nextRoom) {
          localStorage.setItem("syncora_active_project", nextRoom);
          setProjectLoading(true);
        } else {
          localStorage.removeItem("syncora_active_project");
          setProjectLoading(false);
        }
        setActiveProjectId(nextRoom);
        setSaveStatus("idle");
        setDirty(false);
        setOpenMenu(null);
        setConsoleLogs([]);
      }, nextRoom ? "forward" : "backward");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [runTransition]);

  const onRemoteCode = useCallback((lang: Lang, value: string) => {
    setCode((prev) => (prev[lang] === value ? prev : { ...prev, [lang]: value }));
  }, []);

  const { doc, provider, status, synced } = useCollabRoom(activeProjectId, token, user, onRemoteCode);
  const peers = usePeerPresence(provider?.awareness, user?.email?.split("@")[0]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const data = e.data;
      if (!data || data.source !== "syncora-console") return;

      if (data.type === "clear") {
        setConsoleLogs([]);
        return;
      }

      if (!CONSOLE_LEVELS.has(data.type) || !Array.isArray(data.args)) return;

      const entry: ConsoleEntry = {
        id: nextLogId.current++,
        level: data.type,
        message: data.args.map(String).join(" "),
        timestamp: formatTime(),
      };
      setConsoleLogs((prev) =>
        prev.length >= MAX_CONSOLE_LOGS ? [...prev.slice(-(MAX_CONSOLE_LOGS - 1)), entry] : [...prev, entry]
      );
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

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

  const resetRoomState = useCallback((historyMode: "push" | "replace" = "replace") => {
    localStorage.removeItem("syncora_active_project");
    syncRoomUrl(null, historyMode);
    setActiveProjectId(null);
    setSaveStatus("idle");
    setDirty(false);
    setOpenMenu(null);
    setConsoleLogs([]);
  }, []);

  const clearAuthStorage = useCallback(() => {
    localStorage.removeItem("syncora_token");
    localStorage.removeItem("syncora_user");
    setShowTour(false);
    setToken(null);
    setUser(null);
    setCode(DEFAULT_CODE);
    setSrcDoc(buildDocument(DEFAULT_CODE));
  }, []);

  useEffect(() => {
    if (!token) return;
    const onAuthExpired = () => {
      const sharedRoom = new URLSearchParams(window.location.search).get("room");
      if (!sharedRoom) {
        resetRoomState("replace");
      } else {
        localStorage.removeItem("syncora_active_project");
        setSaveStatus("idle");
        setDirty(false);
        setOpenMenu(null);
        setConsoleLogs([]);
      }
      clearAuthStorage();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onAuthExpired);
  }, [token, resetRoomState, clearAuthStorage]);

  const clearActiveRoom = () => {
    runTransition(() => resetRoomState("push"), "backward");
  };

  const handleAuth = (newToken: string, profile: UserProfile) => {
    runTransition(() => {
      localStorage.setItem("syncora_token", newToken);
      localStorage.setItem("syncora_user", JSON.stringify(profile));
      localStorage.setItem("syncora_onboarded", "true");
      setToken(newToken);
      setUser(profile);
      setOnboarded(true);
    }, "forward");
  };

  const handleCompleteOnboarding = useCallback(() => {
    runTransition(
      () => {
        if (showTour) {
          setShowTour(false);
        } else {
          localStorage.setItem("syncora_onboarded", "true");
          setOnboarded(true);
        }
      },
      showTour ? "backward" : "forward"
    );
  }, [runTransition, showTour]);

  const handleReplayOnboarding = () => {
    runTransition(() => {
      setOpenMenu(null);
      setShowTour(true);
    }, "forward");
  };

  const handleOpenProject = (id: string) => {
    runTransition(() => {
      localStorage.setItem("syncora_active_project", id);
      syncRoomUrl(id, "push");
      setProjectLoading(true);
      setActiveProjectId(id);
      setSaveStatus("idle");
      setDirty(false);
      setConsoleLogs([]);
    }, "forward");
  };

  const handleSignOut = () => {
    runTransition(() => {
      resetRoomState("replace");
      clearAuthStorage();
    }, "backward");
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

  const toggleAutoRun = () => {
    setAutoRun((prev) => {
      const next = !prev;
      localStorage.setItem("syncora_auto_run", String(next));
      return next;
    });
  };

  const handleExportHtml = () => {
    exportAsHtml(projectTitle, code);
    setOpenMenu(null);
  };

  const handleExportZip = () => {
    exportAsZip(projectTitle, code);
    setOpenMenu(null);
  };

  const run = useCallback(() => {
    setConsoleLogs([]);
    setSrcDoc(buildDocument(code));
    setRunKey((k) => k + 1);
  }, [code]);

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
    setConsoleLogs([]);
    setSrcDoc(buildDocument(DEFAULT_CODE));
    setRunKey((k) => k + 1);
    setSaveStatus("idle");
    setDirty(true);
    setOpenMenu(null);
  };

  const handleSave = useCallback(async () => {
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
      setDirty(false);
    } catch {
      setSaveStatus("error");
    }
  }, [token, activeProjectId, isOwner, saveStatus, projectTitle, code, layout, isPublic, publicAccess]);

  useEffect(() => {
    if (!token || !activeProjectId) {
      setProjectLoading(false);
      return;
    }
    let active = true;
    setProjectLoading(true);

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
        setConsoleLogs([]);
        setSrcDoc(buildDocument(nextCode));
        setRunKey((k) => k + 1);
        setSaveStatus("idle");
        setDirty(false);
        if (workspace.layout && LAYOUTS.includes(workspace.layout)) setLayout(workspace.layout);
      })
      .catch(() => active && resetRoomState("replace"))
      .finally(() => active && setProjectLoading(false));

    return () => {
      active = false;
    };
  }, [token, activeProjectId, resetRoomState]);

  const viewKey = showTour
    ? "onboarding"
    : !token && !onboarded && !activeProjectId
      ? "onboarding"
      : !token
        ? "auth"
        : !activeProjectId
          ? "dashboard"
          : "ide";

  useEffect(() => {
    if (viewKey !== "ide") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "enter") {
        e.preventDefault();
        run();
      } else if (key === "s") {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [viewKey, run, handleSave]);

  useEffect(() => {
    if (!autoRun || !token || !activeProjectId) return;
    const nextDoc = buildDocument(code);
    if (nextDoc === srcDoc) return;

    const timer = window.setTimeout(() => {
      setConsoleLogs([]);
      setSrcDoc(nextDoc);
      setRunKey((k) => k + 1);
    }, AUTO_RUN_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [autoRun, code, srcDoc, token, activeProjectId]);

  useEffect(() => {
    if (!openMenu) return;
    const onMouseDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".ide-menu-wrap")) setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu]);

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
    setOpenMenu(null);
  };

  const editor = (idx: number) => {
    const cfg = EDITORS[idx];
    return (
      <EditorCard
        config={cfg}
        value={code[cfg.id]}
        yText={doc?.getText(cfg.id)}
        awareness={provider?.awareness}
        synced={synced}
        readOnly={isReadOnly}
        isMobile={isMobile}
        onChange={(v) => {
          setCode((prev) => ({ ...prev, [cfg.id]: v }));
          setSaveStatus("idle");
          setDirty(true);
        }}
        onExpand={() => expandBox(idx)}
        onMinimize={() => minimizeBox(idx)}
      />
    );
  };

  const preview = (
    <div className="preview-pane">
      <div className="preview-container">
        <iframe
          ref={iframeRef}
          key={runKey}
          title="preview"
          className="frame"
          style={{ pointerEvents: dragging ? "none" : "auto" }}
          srcDoc={srcDoc}
          sandbox="allow-scripts allow-modals"
        />
      </div>
      <ConsolePanel
        entries={consoleLogs}
        open={consoleOpen}
        onToggle={() => setConsoleOpen((v) => !v)}
        onClear={() => setConsoleLogs([])}
      />
    </div>
  );

  const isRowTop = layout === "row-top";
  const gridLeft = { width: `${splitRatio}%`, height: "100%", minWidth: 0, overflow: "hidden" };
  const gridRight = { minWidth: 0, overflow: "hidden" };
  const accountInitial = (user?.email?.[0] || "U").toUpperCase();

  return (
    <div key={viewKey} className={`page-stage ${SUPPORTS_VIEW_TRANSITION ? "" : "is-entering"}`}>
      {viewKey === "onboarding" && (
        <OnboardingScreen
          isReplay={showTour}
          onComplete={handleCompleteOnboarding}
        />
      )}

      {viewKey === "auth" && <AuthScreen onAuthenticated={handleAuth} />}

      {viewKey === "dashboard" && token && (
        <Dashboard
          token={token}
          user={user}
          onOpenProject={handleOpenProject}
          onSignOut={handleSignOut}
        />
      )}

      {viewKey === "ide" && (
        <div className={`app ide-page ${dragging ? "no-select" : ""}`}>
          <nav className="topnav ide-nav">
            <div className="ide-nav-left">
              <button
                type="button"
                className="ide-back-btn"
                onClick={clearActiveRoom}
                title="Back to Projects"
                aria-label="Back to Projects"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M19 12H5M12 19l-7-7 7-7" />
                </svg>
                <span className="ide-back-label">Projects</span>
              </button>

              <span className="ide-nav-divider" aria-hidden="true" />

              <div className="brand-group ide-project-meta">
                <svg className="nav-logo" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <rect width="24" height="24" rx="5" fill="#fafafa" />
                  <path d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5" stroke="#09090b" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                  <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill="#09090b" />
                </svg>
                <span className="ide-project-title" title={projectTitle}>
                  {projectTitle}
                </span>
              </div>

              <span className={`ide-vis-pill ${isPublic ? "is-public" : ""}`}>
                {isPublic ? "Public" : "Private"}
              </span>
            </div>

            <div className="ide-nav-center">
              <CollaboratorsMenu
                peers={peers}
                isConnected={status === "connected"}
                isPublic={isPublic}
                isOwner={isOwner}
                publicAccess={publicAccess}
                onToggleAccess={handleToggleAccess}
              />
            </div>

            <div className="ide-nav-right">
              {isOwner && (
                <button
                  type="button"
                  className="tool-btn ide-action-btn"
                  onClick={handleCopyLink}
                  title="Copy shareable room link"
                >
                  {copied ? "Copied ✓" : "Share"}
                </button>
              )}

              {isOwner && (
                <button
                  type="button"
                  className="tool-btn ide-action-btn ide-save-btn"
                  onClick={handleSave}
                  disabled={saveStatus === "saving"}
                  title={`Save workspace (${IS_MAC ? "⌘" : "Ctrl"} + S)`}
                >
                  {dirty && saveStatus === "idle" && (
                    <span className="save-dirty-dot" aria-hidden="true" />
                  )}
                  <span>{SAVE_LABELS[saveStatus]}</span>
                </button>
              )}

              <button
                type="button"
                className={`tool-btn ide-action-btn ide-autorun-btn ${autoRun ? "is-on" : ""}`}
                onClick={toggleAutoRun}
                aria-pressed={autoRun}
                title={
                  autoRun
                    ? "Auto-Run is on (updates 600ms after typing stops)"
                    : "Turn on Auto-Run to refresh preview automatically"
                }
              >
                <span className="autorun-dot" aria-hidden="true" />
                <span>Auto</span>
              </button>

              <button
                type="button"
                className="run-btn ide-run-btn"
                onClick={run}
                title={`Run preview (${IS_MAC ? "⌘" : "Ctrl"} + Enter)`}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M6 4l14 8-14 8V4z" />
                </svg>
                <span>Run</span>
              </button>

              <span className="ide-nav-divider" aria-hidden="true" />

              <div className="ide-menu-wrap">
                <button
                  type="button"
                  className={`ide-icon-btn ${openMenu === "more" ? "active" : ""}`}
                  onClick={() => setOpenMenu((m) => (m === "more" ? null : "more"))}
                  aria-label="More workspace options"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === "more"}
                  title="Workspace options"
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <circle cx="5" cy="12" r="1.75" />
                    <circle cx="12" cy="12" r="1.75" />
                    <circle cx="19" cy="12" r="1.75" />
                  </svg>
                </button>

                {openMenu === "more" && (
                  <div className="popover-box ide-more-menu" role="menu">
                    <div className="pop-section">
                      <div className="pop-title">View Layout</div>
                      <div className="pop-grid">
                        {LAYOUT_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={layout === opt.id}
                            className={`pop-opt ${layout === opt.id ? "active" : ""}`}
                            onClick={() => {
                              setLayout(opt.id);
                              setOpenMenu(null);
                              setSaveStatus("idle");
                              setDirty(true);
                            }}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="pop-section">
                      <div className="pop-title">Export</div>
                      <button
                        type="button"
                        role="menuitem"
                        className="ide-menu-item"
                        onClick={handleExportHtml}
                      >
                        <span>Download Single .html</span>
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        className="ide-menu-item"
                        onClick={handleExportZip}
                      >
                        <span>Download .zip Bundle</span>
                      </button>
                    </div>

                    <div className="pop-section">
                      <button
                        type="button"
                        role="menuitem"
                        className="ide-menu-item"
                        onClick={resetSizes}
                      >
                        <span>Reset Layout</span>
                      </button>
                      {!isReadOnly && (
                        <button
                          type="button"
                          role="menuitem"
                          className="ide-menu-item"
                          onClick={resetCode}
                        >
                          <span>Reset Code to Default</span>
                        </button>
                      )}
                    </div>

                    <div className="pop-section">
                      <div className="pop-title">Keyboard Shortcuts</div>
                      <div className="ide-shortcut-row">
                        <span>Save workspace</span>
                        <kbd>{IS_MAC ? "⌘" : "Ctrl"} + S</kbd>
                      </div>
                      <div className="ide-shortcut-row">
                        <span>Run preview</span>
                        <kbd>{IS_MAC ? "⌘" : "Ctrl"} + Enter</kbd>
                      </div>
                      <div className="ide-shortcut-row">
                        <span>Close menus</span>
                        <kbd>Esc</kbd>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="ide-menu-wrap">
                <button
                  type="button"
                  className={`ide-avatar-btn ${openMenu === "account" ? "active" : ""}`}
                  onClick={() => setOpenMenu((m) => (m === "account" ? null : "account"))}
                  aria-label="Account menu"
                  aria-haspopup="menu"
                  aria-expanded={openMenu === "account"}
                  title={user?.email || "Account"}
                >
                  {accountInitial}
                </button>

                {openMenu === "account" && (
                  <div className="popover-box ide-account-menu" role="menu">
                    {user && (
                      <div className="ide-account-header">
                        <span className="ide-account-label">Signed in as</span>
                        <span className="ide-account-email" title={user.email}>
                          {user.email}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="ide-menu-item"
                      onClick={handleReplayOnboarding}
                    >
                      Quick tour
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="ide-menu-item danger"
                      onClick={handleSignOut}
                    >
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            </div>

            {projectLoading && <div className="ide-loading-bar" aria-hidden="true" />}
          </nav>

          {isMobile && (
            <div className="mobile-readonly-banner" role="status">
              Read-only mode on mobile — open on a desktop browser to edit and collaborate.
            </div>
          )}

          <main ref={workRef} className={`workspace layout-${layout} ${projectLoading ? "is-loading" : ""}`}>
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
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SyncoraApp />
    </ErrorBoundary>
  );
}