import { useEffect, useRef } from "react";

export type ConsoleLevel = "log" | "info" | "warn" | "error";

export interface ConsoleEntry {
  id: number;
  level: ConsoleLevel;
  message: string;
  timestamp: string;
}

interface ConsolePanelProps {
  entries: ConsoleEntry[];
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
}

export default function ConsolePanel({
  entries,
  open,
  onToggle,
  onClear,
}: ConsolePanelProps) {
  const bodyRef = useRef<HTMLDivElement>(null);

  const errorCount = entries.filter((e) => e.level === "error").length;
  const warnCount = entries.filter((e) => e.level === "warn").length;

  useEffect(() => {
    if (open && bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [entries.length, open]);

  return (
    <section className={`console-panel ${open ? "is-open" : ""}`} aria-label="Console output">
      <div className="console-head">
        <button
          type="button"
          className="console-toggle-btn"
          onClick={onToggle}
          aria-expanded={open}
        >
          <svg
            className={`console-chevron ${open ? "is-open" : ""}`}
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
          <span className="console-title">Console</span>
          {entries.length > 0 && (
            <span className="console-badge">{entries.length}</span>
          )}
          {errorCount > 0 && (
            <span className="console-badge is-error">
              {errorCount} {errorCount === 1 ? "error" : "errors"}
            </span>
          )}
          {warnCount > 0 && (
            <span className="console-badge is-warn">
              {warnCount} {warnCount === 1 ? "warn" : "warns"}
            </span>
          )}
        </button>

        <button
          type="button"
          className="console-clear-btn"
          onClick={onClear}
          disabled={entries.length === 0}
          title="Clear console"
        >
          Clear
        </button>
      </div>

      {open && (
        <div className="console-body" ref={bodyRef}>
          {entries.length === 0 ? (
            <div className="console-empty">
              No output yet. Logs and errors from your JavaScript will appear here.
            </div>
          ) : (
            <ul className="console-list">
              {entries.map((entry) => (
                <li key={entry.id} className={`console-row is-${entry.level}`}>
                  <span className="console-level">{entry.level}</span>
                  <pre className="console-msg">{entry.message}</pre>
                  <span className="console-time">{entry.timestamp}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}