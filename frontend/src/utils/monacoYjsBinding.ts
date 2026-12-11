import * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import type { Monaco, OnMount } from "@monaco-editor/react";

type StandaloneEditor = Parameters<OnMount>[0];
type TextModel = NonNullable<ReturnType<StandaloneEditor["getModel"]>>;
type EditOp = Parameters<TextModel["applyEdits"]>[0][number];
type DeltaDecoration = Parameters<StandaloneEditor["deltaDecorations"]>[1][number];
type Disposable = { dispose: () => void };

interface AwarenessSelection {
  anchor: Y.RelativePosition;
  head: Y.RelativePosition;
}

const normalizeLf = (str: string) => str.replace(/\r\n?/g, "\n");

function patchYTextMinimal(yText: Y.Text, expected: string) {
  const current = yText.toString();
  if (current === expected) return;

  let prefix = 0;
  while (
    prefix < current.length &&
    prefix < expected.length &&
    current.charCodeAt(prefix) === expected.charCodeAt(prefix)
  ) {
    prefix++;
  }

  let suffix = 0;
  while (
    suffix < current.length - prefix &&
    suffix < expected.length - prefix &&
    current.charCodeAt(current.length - 1 - suffix) ===
      expected.charCodeAt(expected.length - 1 - suffix)
  ) {
    suffix++;
  }

  const deleteLen = current.length - prefix - suffix;
  const insertStr = expected.slice(prefix, expected.length - suffix);
  if (deleteLen > 0) yText.delete(prefix, deleteLen);
  if (insertStr.length > 0) yText.insert(prefix, insertStr);
}

export class MonacoYjsBinding {
  private readonly doc: Y.Doc;
  private readonly yText: Y.Text;
  private readonly model: TextModel;
  private readonly editor: StandaloneEditor;
  private readonly monaco: Monaco;
  private readonly awareness?: Awareness;
  private readonly undoManager: Y.UndoManager;
  private readonly disposables: Disposable[] = [];

  private isSyncing = false;
  private decorations: string[] = [];
  private savedSelection: AwarenessSelection | null = null;

  private readonly yObserver: (event: Y.YTextEvent, transaction: Y.Transaction) => void;
  private readonly beforeTransactionHandler: () => void;
  private readonly awarenessHandler: () => void;

  constructor(
    yText: Y.Text,
    model: TextModel,
    editor: StandaloneEditor,
    monaco: Monaco,
    awareness?: Awareness
  ) {
    if (!yText.doc) {
      throw new Error("Y.Text must be attached to a Y.Doc before binding.");
    }

    this.doc = yText.doc;
    this.yText = yText;
    this.model = model;
    this.editor = editor;
    this.monaco = monaco;
    this.awareness = awareness;
    this.undoManager = new Y.UndoManager(this.yText, {
      trackedOrigins: new Set([this]),
    });

    this.runMuted(() => {
      this.ensureLf();
      const rawY = this.yText.toString();
      const cleanY = normalizeLf(rawY);
      if (rawY !== cleanY) {
        this.doc.transact(() => {
          for (let i = rawY.length - 1; i >= 0; i--) {
            if (rawY.charCodeAt(i) !== 13) continue;
            this.yText.delete(i, 1);
            if (rawY.charCodeAt(i + 1) !== 10) {
              this.yText.insert(i, "\n");
            }
          }
        }, this);
      }

      const initial = normalizeLf(this.yText.toString());
      if (this.model.getValue() !== initial) {
        this.model.setValue(initial);
      }
      this.ensureLf();
    });

    this.beforeTransactionHandler = () => {
      if (this.isSyncing || this.model.isDisposed()) return;
      const sel = this.editor.getSelection();
      if (!sel) {
        this.savedSelection = null;
        return;
      }
      const startOff = Math.min(this.model.getOffsetAt(sel.getStartPosition()), this.yText.length);
      const endOff = Math.min(this.model.getOffsetAt(sel.getEndPosition()), this.yText.length);
      const isRtl = sel.getDirection() === this.monaco.SelectionDirection.RTL;
      this.savedSelection = {
        anchor: Y.createRelativePositionFromTypeIndex(this.yText, isRtl ? endOff : startOff),
        head: Y.createRelativePositionFromTypeIndex(this.yText, isRtl ? startOff : endOff),
      };
    };

    this.yObserver = (event, transaction) => {
      if (transaction.origin === this || this.model.isDisposed()) return;

      this.runMuted(() => {
        this.ensureLf();

        const rawEdits: { start: number; end: number; text: string }[] = [];
        let index = 0;

        for (const op of event.delta) {
          if (typeof op.retain === "number") {
            index += op.retain;
          } else if (typeof op.delete === "number") {
            const last = rawEdits[rawEdits.length - 1];
            if (last && last.end === index) {
              last.end += op.delete;
            } else {
              rawEdits.push({ start: index, end: index + op.delete, text: "" });
            }
            index += op.delete;
          } else if (typeof op.insert === "string") {
            const clean = normalizeLf(op.insert);
            const last = rawEdits[rawEdits.length - 1];
            if (last && last.end === index) {
              last.text += clean;
            } else {
              rawEdits.push({ start: index, end: index, text: clean });
            }
          }
        }

        if (rawEdits.length > 0) {
          const maxLen = this.model.getValueLength();
          const edits: EditOp[] = rawEdits.map((edit) => {
            const startPos = this.model.getPositionAt(Math.min(edit.start, maxLen));
            const endPos = this.model.getPositionAt(Math.min(edit.end, maxLen));
            return {
              range: new this.monaco.Range(
                startPos.lineNumber,
                startPos.column,
                endPos.lineNumber,
                endPos.column
              ),
              text: edit.text,
              forceMoveMarkers: true,
            };
          });
          this.model.applyEdits(edits);
          this.ensureLf();
        }

        const expected = normalizeLf(this.yText.toString());
        if (this.model.getValue() !== expected) {
          this.model.setValue(expected);
          this.ensureLf();
          this.restoreSavedSelection();
        }
      });

      this.savedSelection = null;
      this.renderRemoteCursors();
    };

    this.awarenessHandler = () => this.renderRemoteCursors();

    this.doc.on("beforeAllTransactions", this.beforeTransactionHandler);
    this.yText.observe(this.yObserver);
    this.awareness?.on("change", this.awarenessHandler);

    this.disposables.push(
      this.model.onDidChangeContent((event) => {
        if (this.isSyncing || this.model.isDisposed()) return;

        this.runMuted(() => {
          const wasCrlf = this.model.getEOL() !== "\n";
          if (wasCrlf) this.ensureLf();

          const sortedChanges = [...event.changes].sort(
            (a, b) => b.rangeOffset - a.rangeOffset
          );

          this.doc.transact(() => {
            if (!wasCrlf) {
              for (const change of sortedChanges) {
                const cleanText = normalizeLf(change.text);
                const safeOffset = Math.min(change.rangeOffset, this.yText.length);
                const safeDelete = Math.min(
                  change.rangeLength,
                  this.yText.length - safeOffset
                );
                if (safeDelete > 0) this.yText.delete(safeOffset, safeDelete);
                if (cleanText.length > 0) this.yText.insert(safeOffset, cleanText);
              }
            }

            const expected = normalizeLf(this.model.getValue());
            if (this.yText.toString() !== expected) {
              patchYTextMinimal(this.yText, expected);
            }
          }, this);
        });

        this.broadcastSelection();
        this.renderRemoteCursors();
      }),
      this.editor.onDidChangeCursorSelection(() => this.broadcastSelection()),
      this.editor.onDidFocusEditorText(() => this.broadcastSelection()),
      this.editor.onKeyDown((e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (!mod || e.altKey) return;
        if (e.keyCode === this.monaco.KeyCode.KeyZ && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          this.undoManager.undo();
        } else if (
          (e.keyCode === this.monaco.KeyCode.KeyZ && e.shiftKey) ||
          e.keyCode === this.monaco.KeyCode.KeyY
        ) {
          e.preventDefault();
          e.stopPropagation();
          this.undoManager.redo();
        }
      })
    );

    this.renderRemoteCursors();
  }

  private runMuted(fn: () => void) {
    if (this.isSyncing) return;
    this.isSyncing = true;
    try {
      fn();
    } finally {
      this.isSyncing = false;
    }
  }

  private ensureLf() {
    if (!this.model.isDisposed() && this.model.getEOL() !== "\n") {
      this.model.setEOL(this.monaco.editor.EndOfLineSequence.LF);
    }
  }

  private restoreSavedSelection() {
    if (!this.savedSelection || this.model.isDisposed()) return;
    const anchorAbs = Y.createAbsolutePositionFromRelativePosition(
      this.savedSelection.anchor,
      this.doc
    );
    const headAbs = Y.createAbsolutePositionFromRelativePosition(
      this.savedSelection.head,
      this.doc
    );
    if (
      !anchorAbs ||
      !headAbs ||
      anchorAbs.type !== this.yText ||
      headAbs.type !== this.yText
    ) {
      return;
    }

    const maxLen = this.model.getValueLength();
    const anchorPos = this.model.getPositionAt(Math.min(anchorAbs.index, maxLen));
    const headPos = this.model.getPositionAt(Math.min(headAbs.index, maxLen));
    this.editor.setSelection(
      new this.monaco.Selection(
        anchorPos.lineNumber,
        anchorPos.column,
        headPos.lineNumber,
        headPos.column
      )
    );
  }

  private broadcastSelection() {
    if (!this.awareness || this.model.isDisposed() || !this.editor.hasTextFocus()) return;
    const sel = this.editor.getSelection();
    if (!sel) return;

    const startOff = this.model.getOffsetAt(sel.getStartPosition());
    const endOff = this.model.getOffsetAt(sel.getEndPosition());
    const isRtl = sel.getDirection() === this.monaco.SelectionDirection.RTL;

    const anchor = Y.createRelativePositionFromTypeIndex(
      this.yText,
      Math.min(isRtl ? endOff : startOff, this.yText.length)
    );
    const head = Y.createRelativePositionFromTypeIndex(
      this.yText,
      Math.min(isRtl ? startOff : endOff, this.yText.length)
    );

    const current = this.awareness.getLocalState()?.selection as
      | AwarenessSelection
      | undefined;
    if (
      current?.anchor &&
      current?.head &&
      Y.compareRelativePositions(anchor, current.anchor) &&
      Y.compareRelativePositions(head, current.head)
    ) {
      return;
    }

    this.awareness.setLocalStateField("selection", { anchor, head });
  }

  private renderRemoteCursors() {
    if (!this.awareness || this.model.isDisposed()) return;
    const nextDecorations: DeltaDecoration[] = [];

    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.awareness!.clientID) return;
      const sel = state?.selection as AwarenessSelection | undefined;
      if (!sel?.anchor || !sel?.head) return;

      const anchorAbs = Y.createAbsolutePositionFromRelativePosition(sel.anchor, this.doc);
      const headAbs = Y.createAbsolutePositionFromRelativePosition(sel.head, this.doc);
      if (!anchorAbs || !headAbs) return;
      if (anchorAbs.type !== this.yText || headAbs.type !== this.yText) return;

      const maxLen = this.model.getValueLength();
      const start = this.model.getPositionAt(Math.min(anchorAbs.index, maxLen));
      const end = this.model.getPositionAt(Math.min(headAbs.index, maxLen));

      if (anchorAbs.index !== headAbs.index) {
        const isForward = anchorAbs.index < headAbs.index;
        const range = isForward
          ? new this.monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column)
          : new this.monaco.Range(end.lineNumber, end.column, start.lineNumber, start.column);
        nextDecorations.push({
          range,
          options: {
            className: `yRemoteSelection yRemoteSelection-${clientId}`,
          },
        });
      }

      nextDecorations.push({
        range: new this.monaco.Range(
          end.lineNumber,
          end.column,
          end.lineNumber,
          end.column
        ),
        options: {
          beforeContentClassName: `yRemoteSelectionHead yRemoteSelectionHead-${clientId}`,
          stickiness:
            this.monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges,
        },
      });
    });

    this.decorations = this.editor.deltaDecorations(this.decorations, nextDecorations);
  }

  destroy() {
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
    this.yText.unobserve(this.yObserver);
    this.doc.off("beforeAllTransactions", this.beforeTransactionHandler);
    this.awareness?.off("change", this.awarenessHandler);
    this.undoManager.destroy();
    if (!this.model.isDisposed()) {
      this.decorations = this.editor.deltaDecorations(this.decorations, []);
    }
  }
}