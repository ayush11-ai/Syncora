import { useCallback, useEffect, useState, type ReactNode } from "react";

interface OnboardingScreenProps {
  isReplay?: boolean;
  onComplete: () => void;
}

type Direction = "forward" | "backward";

interface Step {
  title: string;
  tagline: string;
  visual: () => ReactNode;
}

function WorkspaceGraphic() {
  return (
    <div className="ob-stage-canvas" aria-hidden="true">
      <div className="ob-mock-ide">
        <div className="ob-mock-code">
          <div className="ob-mock-tabs">
            <span className="is-active">HTML</span>
            <span>CSS</span>
            <span>JS</span>
          </div>
          <div className="ob-bars">
            <span className="ob-bar w-60 is-bright" />
            <span className="ob-bar w-85" />
            <span className="ob-bar w-45" />
            <span className="ob-bar w-75 is-bright" />
            <span className="ob-bar w-50" />
          </div>
        </div>

        <div className="ob-mock-preview">
          <div className="ob-mock-card">
            <span className="ob-mock-dot" />
            <span className="ob-mock-line w-70" />
            <span className="ob-mock-line w-45 is-soft" />
            <span className="ob-mock-pill" />
          </div>
        </div>
      </div>
    </div>
  );
}

function CollabGraphic() {
  return (
    <div className="ob-stage-canvas" aria-hidden="true">
      <div className="ob-mock-collab">
        <div className="ob-collab-top">
          <span className="ob-live-badge">
            <span className="ob-live-dot" />
            2 live
          </span>
          <span className="ob-perm-tag">Can Edit</span>
        </div>

        <div className="ob-collab-body">
          <div className="ob-code-row">
            <span className="ob-bar w-45" />
            <span className="ob-caret is-light" data-name="You" />
          </div>
          <div className="ob-code-row">
            <span className="ob-bar w-75 is-bright" />
          </div>
          <div className="ob-code-row is-hl">
            <span className="ob-bar w-55 is-bright" />
            <span className="ob-caret is-dark" data-name="Guest" />
          </div>
          <div className="ob-code-row">
            <span className="ob-bar w-35" />
          </div>
        </div>
      </div>
    </div>
  );
}

function ShipGraphic() {
  return (
    <div className="ob-stage-canvas" aria-hidden="true">
      <div className="ob-mock-files">
        <div className="ob-file-card is-back">
          <span className="ob-file-ext">CSS</span>
          <span className="ob-file-name">styles.css</span>
        </div>
        <div className="ob-file-card is-mid">
          <span className="ob-file-ext">HTML</span>
          <span className="ob-file-name">index.html</span>
        </div>
        <div className="ob-file-card is-front">
          <div className="ob-zip-icon">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </div>
          <span className="ob-file-name is-strong">project.zip</span>
          <span className="ob-file-meta">Ready to export</span>
        </div>
      </div>
    </div>
  );
}

const STEPS: Step[] = [
  {
    title: "Code and preview instantly.",
    tagline: "HTML, CSS, JavaScript, and a built-in console in one clean workspace.",
    visual: WorkspaceGraphic,
  },
  {
    title: "Build together, live.",
    tagline: "Share a room link, see live cursors, and switch edit access anytime.",
    visual: CollabGraphic,
  },
  {
    title: "Start fast. Export clean.",
    tagline: "Pick a starter template and download your project as HTML or ZIP.",
    visual: ShipGraphic,
  },
];

export default function OnboardingScreen({
  isReplay = false,
  onComplete,
}: OnboardingScreenProps) {
  const [{ index, dir }, setNav] = useState<{ index: number; dir: Direction }>({
    index: 0,
    dir: "forward",
  });

  const current = STEPS[index];
  const isFirst = index === 0;
  const isLast = index === STEPS.length - 1;

  const stepBy = useCallback((delta: number) => {
    setNav((prev) => {
      const next = Math.min(STEPS.length - 1, Math.max(0, prev.index + delta));
      if (next === prev.index) return prev;
      return { index: next, dir: delta > 0 ? "forward" : "backward" };
    });
  }, []);

  const goTo = useCallback((target: number) => {
    setNav((prev) => {
      if (target === prev.index || target < 0 || target >= STEPS.length) return prev;
      return { index: target, dir: target > prev.index ? "forward" : "backward" };
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") {
        e.preventDefault();
        onComplete();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepBy(1);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepBy(-1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onComplete, stepBy]);

  return (
    <div className="ob-page" role="region" aria-label="Welcome to Syncora">
      <header className="ob-header">
        <div className="ob-brand">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
  <rect width="24" height="24" rx="5" fill="#fafafa" />
  <path
    d="M8.5 7.5 3.5 12l5 4.5M15.5 7.5l5 4.5-5 4.5"
    stroke="#09090b"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    fill="none"
  />
  <path d="m13.5 4.5-5 8h5l-3 7 6-9h-5l2-6z" fill="#09090b" />
</svg>
          <span>Syncora</span>
        </div>

        <button type="button" className="ob-skip" onClick={onComplete}>
          {isReplay ? "Close" : "Skip"}
        </button>
      </header>

      <main className="ob-main">
        <div key={index} className={`ob-slide is-${dir}`} aria-live="polite">
          {current.visual()}
          <h1 className="ob-title">{current.title}</h1>
          <p className="ob-tagline">{current.tagline}</p>
        </div>

        <div className="ob-controls">
          <div className="ob-dots" role="tablist" aria-label="Onboarding steps">
            {STEPS.map((step, idx) => (
              <button
                key={step.title}
                type="button"
                role="tab"
                aria-selected={idx === index}
                aria-label={`Step ${idx + 1} of ${STEPS.length}`}
                className={`ob-dot ${idx === index ? "is-active" : ""}`}
                onClick={() => goTo(idx)}
              />
            ))}
          </div>

          <div className="ob-actions">
            <button
              type="button"
              className="ob-btn ob-btn-ghost"
              onClick={() => stepBy(-1)}
              disabled={isFirst}
            >
              Back
            </button>
            <button
              type="button"
              className="ob-btn ob-btn-solid"
              onClick={() => (isLast ? onComplete() : stepBy(1))}
            >
              {isLast ? (isReplay ? "Done" : "Start Building →") : "Next"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}