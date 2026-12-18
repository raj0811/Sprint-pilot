'use client';

import '@excalidraw/excalidraw/index.css';
import { Excalidraw, MainMenu, WelcomeScreen, convertToExcalidrawElements, exportToSvg, getNonDeletedElements } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState, ExcalidrawProps, BinaryFiles } from '@excalidraw/excalidraw/types';
import { ArrowLeft, Check, Moon, Sparkles, Sun } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { CanvasDocument, CanvasUpdate } from './canvas-types';
import { CanvasAiPanel, type CanvasDraftRequest } from './canvas-ai-panel';

type SceneElements = Parameters<NonNullable<ExcalidrawProps['onChange']>>[0];
type SceneElement = SceneElements[number];
type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];
type Snapshot = { elements: SceneElements; files: BinaryFiles; background: string; signature: string };
const MAX_SCENE_BYTES = 8 * 1024 * 1024;

function legacyElements(canvas: CanvasDocument): SceneElements {
  const skeletons: Skeletons = canvas.elements.map((element) => {
    const { id, x, y, w, h, kind, text } = element;
    if (kind === 'text') return { type: 'text', id, x, y, text: text ?? '', fontSize: 22 };
    if (kind === 'arrow') return { type: 'arrow', id, x, y, width: Math.abs(w), height: Math.abs(h), points: [[0, 0], [w, h]] } as NonNullable<Skeletons>[number];
    return { type: kind === 'pen' ? 'rectangle' : kind, id, x: x + Math.min(w, 0), y: y + Math.min(h, 0), width: Math.max(1, Math.abs(w)), height: Math.max(1, Math.abs(h)) };
  });
  return convertToExcalidrawElements(skeletons, { regenerateIds: false }).map((shape, index) => {
    const original = canvas.elements[index];
    if (original?.kind !== 'pen' || !original.points?.length) return shape;
    const xs = original.points.map((point) => point.x);
    const ys = original.points.map((point) => point.y);
    return {
      ...shape, type: 'freedraw', x: original.x, y: original.y,
      width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys),
      points: original.points.map((point) => [point.x, point.y]), pressures: [], simulatePressure: true,
      lastCommittedPoint: null,
    } as SceneElement;
  });
}

export default function CanvasEditor({ canvas, backLabel, dark, onSave, onDraft, onClose, readOnly = false }: {
  canvas: CanvasDocument;
  backLabel: string;
  dark: boolean;
  readOnly?: boolean;
  onSave: (document: CanvasUpdate) => Promise<CanvasDocument>;
  onDraft: (request: CanvasDraftRequest) => Promise<{ skeleton: Record<string, unknown>[]; shapes: number; arrows: number }>;
  onClose: () => void;
}) {
  const [theme, setTheme] = useState<'dark' | 'light'>(dark ? 'dark' : 'light');
  const [initial] = useState<ExcalidrawInitialDataState>(() => ({
    elements: canvas.scene ? canvas.scene.elements as SceneElements : legacyElements(canvas),
    files: canvas.scene?.files as BinaryFiles | undefined,
    appState: { viewBackgroundColor: canvas.scene?.viewBackgroundColor ?? '#ffffff' },
    scrollToContent: true,
  }));
  const [title, setTitle] = useState(canvas.title);
  const [savedTitle, setSavedTitle] = useState(canvas.title);
  const [signature, setSignature] = useState('');
  const [savedSignature, setSavedSignature] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [failed, setFailed] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const header = useRef<HTMLInputElement>(null);
  const [editor, setEditor] = useState<ExcalidrawImperativeAPI | null>(null);
  const snapshot = useRef<Snapshot | null>(null);
  const revision = useRef(canvas.revision);
  const inFlight = useRef(false);

  const dirty = title.trim() !== savedTitle || signature !== savedSignature;
  const saveKey = JSON.stringify([title.trim(), signature]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    header.current?.focus({ preventScroll: true });
    return () => { if (previousFocus instanceof HTMLElement) previousFocus.focus({ preventScroll: true }); };
  }, []);

  function change(elements: SceneElements, background: string, allFiles: BinaryFiles) {
    const live = getNonDeletedElements(elements);
    const ids = new Set<string>(live.flatMap((item) => item.type === 'image' && item.fileId ? [item.fileId] : []));
    const files = Object.fromEntries(Object.entries(allFiles).filter(([id]) => ids.has(id)));
    const hash = JSON.stringify([live.map(({ id, version, versionNonce }) => [id, version, versionNonce]), background, Object.keys(files).sort()]);
    if (!snapshot.current) setSavedSignature(hash);
    snapshot.current = { elements: live, files, background, signature: hash };
    setSignature(hash);
  }

  async function save() {
    const current = snapshot.current;
    if (readOnly || inFlight.current || !current || !dirty || !title.trim()) return;
    const nextTitle = title.trim();
    const key = JSON.stringify([nextTitle, current.signature]);
    const scene = { elements: current.elements, files: current.files, viewBackgroundColor: current.background };
    if (new TextEncoder().encode(JSON.stringify(scene)).byteLength > MAX_SCENE_BYTES) {
      setFailed(key);
      setError('This canvas is too large to save. Try removing large images.');
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      let previewSvg = '';
      if (current.elements.length) {
        try {
          previewSvg = (await exportToSvg({
            elements: current.elements,
            files: current.files,
            appState: { ...editor?.getAppState(), viewBackgroundColor: current.background, exportBackground: true, exportWithDarkMode: false },
            exportPadding: 12,
            skipInliningFonts: true,
          })).outerHTML;
        } catch {
          // Previews are optional. The full editable scene is saved independently.
        }
      }
      const result = await onSave({ _id: canvas._id, title: nextTitle, revision: revision.current, scene, previewSvg: previewSvg.length <= 400_000 ? previewSvg : '' });
      revision.current = result.revision;
      setSavedTitle(result.title);
      setSavedSignature(current.signature);
      setFailed('');
    } catch (cause) {
      setFailed(key);
      setError(cause instanceof Error ? cause.message : 'Could not save the canvas.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const autosave = useEffectEvent(() => { void save(); });
  useEffect(() => {
    if (!dirty || !signature || saving || confirmClose || failed === saveKey || !title.trim()) return;
    const timer = window.setTimeout(() => autosave(), 1200);
    return () => window.clearTimeout(timer);
  }, [dirty, signature, saving, confirmClose, failed, saveKey, title]);

  useEffect(() => {
    if (!dirty && !saving) return;
    const preventLoss = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', preventLoss);
    return () => window.removeEventListener('beforeunload', preventLoss);
  }, [dirty, saving]);

  function close() {
    if (inFlight.current) return;
    if (dirty) setConfirmClose(true);
    else onClose();
  }

  return <div role="dialog" aria-modal="true" className="drawing-editor excalidraw-editor" aria-label="Canvas editor"
    onKeyDownCapture={(event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        event.stopPropagation();
        void save();
      }
    }}>
    <header className="drawing-header excalidraw-header">
      <button type="button" className="canvas-back" disabled={saving} onClick={close} aria-label={`Back to ${backLabel}`}><ArrowLeft size={17} /><span>{backLabel}</span></button>
      <input ref={header} aria-label="Canvas title" readOnly={readOnly} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} />
      <span className="canvas-save-state" role="status"><i data-status={saving ? 'saving' : dirty ? 'dirty' : 'saved'} />{saving ? 'Saving…' : dirty ? (failed === saveKey ? 'Not saved' : 'Unsaved changes') : 'Saved'}</span>
      {!readOnly && <button type="button" className="button-secondary" aria-pressed={aiOpen} onClick={() => setAiOpen((open) => !open)}><Sparkles size={15} /> AI</button>}
      {!readOnly && <button type="button" className="button-primary canvas-save-button" disabled={saving || !dirty || !title.trim()} onClick={() => void save()}><Check size={15} /> Save</button>}
      <button type="button" className="icon-button" aria-label={theme === 'dark' ? 'Switch to light canvas' : 'Switch to dark canvas'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}</button>
    </header>
    {error && <p className="drawing-message form-error" role="alert">{error}</p>}
    {confirmClose && <div className="drawing-message" role="alert">
      <span>Close this canvas and discard unsaved changes?</span>
      <button className="button-secondary" onClick={() => setConfirmClose(false)}>Keep editing</button>
      <button className="button-secondary" onClick={onClose}>Discard</button>
    </div>}
    <div className="excalidraw-surface">
      <Excalidraw
        excalidrawAPI={setEditor}
        initialData={initial}
        onChange={(elements, appState, files) => change(elements, appState.viewBackgroundColor, files)}
        theme={theme}
        viewModeEnabled={readOnly}
        name={title}
        UIOptions={{ canvasActions: { toggleTheme: false, loadScene: false, saveToActiveFile: false, export: false } }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
          <MainMenu.DefaultItems.Help />
        </MainMenu>
        <WelcomeScreen>
          <WelcomeScreen.Hints.ToolbarHint />
          <WelcomeScreen.Hints.HelpHint />
          <WelcomeScreen.Center>
            <WelcomeScreen.Center.Heading>Sketch flows, boxes and arrows for {backLabel}. Changes save automatically.</WelcomeScreen.Center.Heading>
          </WelcomeScreen.Center>
        </WelcomeScreen>
      </Excalidraw>
      {aiOpen && editor && <CanvasAiPanel editor={editor} request={onDraft} onClose={() => setAiOpen(false)} />}
    </div>
  </div>;
}
