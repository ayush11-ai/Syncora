import { useEffect, useMemo, useRef, useState } from "react";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import { MonacoBinding } from "y-monaco";
import type { EditorConfig } from "../utils/constants";

type MonacoInstance = Parameters<BeforeMount>[0];

const defineTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme("syncora-dark", {
    base: "vs-dark",
    inherit: true,
    rules: [],
    colors: {
      "editor.background": "#09090b",
      "editor.lineHighlightBackground": "#18181b",
      "editorGutter.background": "#09090b",
    },
  });
};

const EDITOR_OPTIONS = {
  fontSize: 13,
  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
  minimap: { enabled: false },
  padding: { top: 12 },
  wordWrap: "on" as const,
  scrollBeyondLastLine: false,
  lineNumbersMinChars: 3,
  overviewRulerLanes: 0,
  hideCursorInOverviewRuler: true,
  scrollbar: {
    vertical: "hidden" as const,
    horizontal: "hidden" as const,
  },
};

interface EditorCardProps {
  config: EditorConfig;
  value: string;
  onChange: (value: string) => void;
  yText?: Y.Text;
  awareness?: Awareness;
  synced?: boolean;
  readOnly?: boolean;
  isMobile?: boolean;
  onExpand?: () => void;
  onMinimize?: () => void;
}

export default function EditorCard({
  config,
  value,
  onChange,
  yText,
  awareness,
  synced = false,
  readOnly = false,
  isMobile = false,
  onExpand,
  onMinimize,
}: EditorCardProps) {
  const { id, label, file } = config;
  const [editor, setEditor] = useState<Parameters<OnMount>[0] | null>(null);
  const monacoRef = useRef<MonacoInstance | null>(null);

  const options = useMemo(
    () => ({ ...EDITOR_OPTIONS, readOnly, domReadOnly: readOnly }),
    [readOnly]
  );

  useEffect(() => {
    if (isMobile) setEditor(null);
  }, [isMobile]);

  useEffect(() => {
    if (isMobile || !editor) return;
    editor.updateOptions({ readOnly, domReadOnly: readOnly });
    const textarea = editor.getDomNode()?.querySelector("textarea");
    if (textarea) {
      textarea.readOnly = readOnly;
      textarea.setAttribute("inputmode", readOnly ? "none" : "text");
    }
  }, [isMobile, editor, readOnly]);

  useEffect(() => {
    if (isMobile || !editor || !yText || !synced) return;
    const model = editor.getModel();
    if (!model) return;

    const lf = monacoRef.current?.editor.EndOfLineSequence.LF ?? 0;
    const forceLf = () => {
      if (model.getEOL() !== "\n") {
        model.setEOL(lf);
      }
    };

    forceLf();

    if (readOnly) {
      const syncFromY = () => {
        const next = yText.toString().replace(/\r\n?/g, "\n");
        if (model.getValue() !== next) {
          model.setValue(next);
          forceLf();
        }
      };
      syncFromY();
      yText.observe(syncFromY);
      return () => yText.unobserve(syncFromY);
    }

    const currentY = yText.toString();
    if (currentY.includes("\r") && yText.doc) {
      yText.doc.transact(() => {
        for (let i = currentY.length - 1; i >= 0; i--) {
          if (currentY.charCodeAt(i) !== 13) continue;
          yText.delete(i, 1);
          if (currentY.charCodeAt(i + 1) !== 10) {
            yText.insert(i, "\n");
          }
        }
      });
    }

    const binding = new MonacoBinding(yText, model, new Set([editor]), awareness);
    forceLf();

    const eolListener = model.onDidChangeOptions(forceLf);

    return () => {
      eolListener.dispose();
      binding.destroy();
    };
  }, [isMobile, editor, yText, awareness, synced, readOnly]);

  return (
    <section className="box">
      <header className="box-head">
        <div className="box-head-left">
          <span className="badge-tag">{label}</span>
          <span className="file-txt">{file}</span>
        </div>
        {(onExpand || onMinimize) && (
          <div className="box-head-actions">
            {onMinimize && (
              <button
                type="button"
                className="mini-btn"
                onClick={onMinimize}
                title="Minimize pane"
                aria-label={`Minimize ${file}`}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M5 12h14" />
                </svg>
              </button>
            )}
            {onExpand && (
              <button
                type="button"
                className="mini-btn"
                onClick={onExpand}
                title="Expand pane"
                aria-label={`Expand ${file}`}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
              </button>
            )}
          </div>
        )}
      </header>
      <div className="box-body">
        {isMobile ? (
          <pre className="mobile-code-viewer" aria-label={`${file} (read-only)`}>
            <code>{value}</code>
          </pre>
        ) : (
          <Editor
            language={id}
            value={yText ? undefined : value}
            theme="syncora-dark"
            beforeMount={(monaco) => {
              monacoRef.current = monaco;
              defineTheme(monaco);
            }}
            onMount={(ed, monaco) => {
              monacoRef.current = monaco;
              ed.getModel()?.setEOL(monaco.editor.EndOfLineSequence.LF);
              setEditor(ed);
            }}
            onChange={yText || readOnly ? undefined : (v) => onChange(v ?? "")}
            options={options}
          />
        )}
      </div>
    </section>
  );
}