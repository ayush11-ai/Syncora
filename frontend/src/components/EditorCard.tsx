import { useEffect, useMemo, useState } from "react";
import Editor, { type BeforeMount, type OnMount } from "@monaco-editor/react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import type { EditorConfig } from "../utils/constants";

type MonacoInstance = Parameters<BeforeMount>[0];
type StandaloneEditor = Parameters<OnMount>[0];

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
  readOnly?: boolean;
  onExpand?: () => void;
  onMinimize?: () => void;
}

export default function EditorCard({
  config,
  value,
  onChange,
  yText,
  awareness,
  readOnly = false,
  onExpand,
  onMinimize,
}: EditorCardProps) {
  const { id, label, file } = config;
  const [editorState, setEditorState] = useState<{
    editor: StandaloneEditor;
    monaco: MonacoInstance;
  } | null>(null);

  const options = useMemo(
    () => ({ ...EDITOR_OPTIONS, readOnly, domReadOnly: readOnly }),
    [readOnly]
  );

  useEffect(() => {
    if (!editorState || !yText) return;
    const { editor, monaco } = editorState;
    const model = editor.getModel();
    if (!model) return;

    const LOCAL_ORIGIN = { source: "monaco-local" };
    let isApplyingRemote = false;

    const ensureLf = () => {
      if (model.getEOL() !== "\n") {
        model.setEOL(monaco.editor.EndOfLineSequence.LF);
      }
    };

    const normalizeYText = (): boolean => {
      const raw = yText.toString();
      if (!raw.includes("\r") || !yText.doc) return false;
      yText.doc.transact(() => {
        yText.delete(0, yText.length);
        yText.insert(0, raw.replace(/\r\n?/g, "\n"));
      }, LOCAL_ORIGIN);
      return true;
    };

    ensureLf();
    normalizeYText();

    const initialText = yText.toString();
    if (model.getValue() !== initialText) {
      isApplyingRemote = true;
      model.setValue(initialText);
      ensureLf();
      isApplyingRemote = false;
    }

    const contentDisposable = model.onDidChangeContent((event) => {
      if (isApplyingRemote || !yText.doc) return;

      yText.doc.transact(() => {
        const sorted = [...event.changes].sort((a, b) => b.rangeOffset - a.rangeOffset);
        for (const change of sorted) {
          const cleanText = change.text.replace(/\r\n?/g, "\n");
          if (change.rangeLength > 0) {
            yText.delete(change.rangeOffset, change.rangeLength);
          }
          if (cleanText.length > 0) {
            yText.insert(change.rangeOffset, cleanText);
          }
        }

        const modelText = model.getValue().replace(/\r\n?/g, "\n");
        const currentY = yText.toString();
        if (currentY !== modelText) {
          let prefix = 0;
          while (
            prefix < currentY.length &&
            prefix < modelText.length &&
            currentY[prefix] === modelText[prefix]
          ) {
            prefix++;
          }
          let suffix = 0;
          while (
            suffix < currentY.length - prefix &&
            suffix < modelText.length - prefix &&
            currentY[currentY.length - 1 - suffix] === modelText[modelText.length - 1 - suffix]
          ) {
            suffix++;
          }
          const deleteLen = currentY.length - prefix - suffix;
          const insertStr = modelText.slice(prefix, modelText.length - suffix);
          if (deleteLen > 0) yText.delete(prefix, deleteLen);
          if (insertStr.length > 0) yText.insert(prefix, insertStr);
        }
      }, LOCAL_ORIGIN);
    });

    const yObserver = (event: Y.YTextEvent, transaction: Y.Transaction) => {
      if (transaction.origin === LOCAL_ORIGIN) return;

      isApplyingRemote = true;
      try {
        if (normalizeYText()) {
          model.setValue(yText.toString());
          ensureLf();
          return;
        }

        let index = 0;
        for (const op of event.delta) {
          if (typeof op.retain === "number") {
            index += op.retain;
          } else if (typeof op.insert === "string") {
            const pos = model.getPositionAt(index);
            const range = new monaco.Range(
              pos.lineNumber,
              pos.column,
              pos.lineNumber,
              pos.column
            );
            model.applyEdits([{ range, text: op.insert, forceMoveMarkers: true }]);
            index += op.insert.length;
          } else if (typeof op.delete === "number") {
            const startPos = model.getPositionAt(index);
            const endPos = model.getPositionAt(index + op.delete);
            const range = new monaco.Range(
              startPos.lineNumber,
              startPos.column,
              endPos.lineNumber,
              endPos.column
            );
            model.applyEdits([{ range, text: "", forceMoveMarkers: true }]);
          }
        }

        const expected = yText.toString();
        if (model.getValue() !== expected) {
          const sel = editor.getSelection();
          const startOffset = sel ? model.getOffsetAt(sel.getStartPosition()) : 0;
          const endOffset = sel ? model.getOffsetAt(sel.getEndPosition()) : 0;
          model.setValue(expected);
          ensureLf();
          if (sel) {
            const s = model.getPositionAt(Math.min(startOffset, expected.length));
            const e = model.getPositionAt(Math.min(endOffset, expected.length));
            editor.setSelection(new monaco.Range(s.lineNumber, s.column, e.lineNumber, e.column));
          }
        }
      } finally {
        isApplyingRemote = false;
      }
    };

    yText.observe(yObserver);

    const cursorDisposable = editor.onDidChangeCursorSelection((e) => {
      if (!awareness) return;
      awareness.setLocalStateField("cursor", {
        lang: id,
        lineNumber: e.selection.positionLineNumber,
        column: e.selection.positionColumn,
      });
    });

    const eolDisposable = model.onDidChangeOptions(ensureLf);

    return () => {
      contentDisposable.dispose();
      cursorDisposable.dispose();
      eolDisposable.dispose();
      yText.unobserve(yObserver);
    };
  }, [editorState, yText, awareness, id]);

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
        <Editor
          language={id}
          value={yText ? undefined : value}
          theme="syncora-dark"
          beforeMount={defineTheme}
          onMount={(editor, monaco) => {
            editor.getModel()?.setEOL(monaco.editor.EndOfLineSequence.LF);
            setEditorState({ editor, monaco });
          }}
          onChange={yText ? undefined : (v) => onChange(v ?? "")}
          options={options}
        />
      </div>
    </section>
  );
}