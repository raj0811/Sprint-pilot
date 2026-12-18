'use client';

import { useState } from 'react';
import { CaptureUpdateAction, convertToExcalidrawElements } from '@excalidraw/excalidraw';
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types';
import { Sparkles, X } from 'lucide-react';

type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];
type SceneElement = ReturnType<ExcalidrawImperativeAPI["getSceneElements"]>[number];

/** The fields this panel reads; Excalidraw's own types differ per element kind. */
type Loose = {
  id: string; type: string; isDeleted?: boolean; x: number; y: number; width: number; height: number;
  containerId?: string | null; text?: string; originalText?: string;
  startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null;
};

const SHAPES = new Set(["rectangle", "ellipse", "diamond"]);

/**
 * Reads the boxes-and-arrows diagram on the canvas (labelled shapes plus the arrows bound to them),
 * so the AI can change it. Freehand drawings, images and loose lines aren't part of it and are never touched.
 */
function readDiagram(elements: readonly SceneElement[]) {
  const live = (elements as unknown as Loose[]).filter((element) => !element.isDeleted);
  const shapes = live.filter((element) => SHAPES.has(element.type));
  const shapeIds = new Set(shapes.map((shape) => shape.id));
  const labelOf = new Map(live.filter((element) => element.type === "text" && element.containerId).map((text) => [text.containerId!, (text.originalText ?? text.text ?? "").trim()]));
  const arrows = live.filter((element) => element.type === "arrow" && element.startBinding && element.endBinding
    && shapeIds.has(element.startBinding.elementId) && shapeIds.has(element.endBinding.elementId));

  const nodeId = new Map(shapes.map((shape, index) => [shape.id, `n${index + 1}`]));
  const owned = new Set([...shapes, ...arrows].map((element) => element.id));
  const diagramIds = new Set([...owned, ...live.filter((element) => element.type === "text" && element.containerId && owned.has(element.containerId)).map((text) => text.id)]);
  const box = (items: Loose[]) => items.length ? {
    x: Math.min(...items.map((item) => item.x)), y: Math.min(...items.map((item) => item.y)),
    right: Math.max(...items.map((item) => item.x + item.width)),
  } : null;

  return {
    diagram: {
      nodes: shapes.map((shape) => ({ id: nodeId.get(shape.id)!, label: labelOf.get(shape.id) ?? "", shape: shape.type })),
      edges: arrows.map((arrow) => ({ from: nodeId.get(arrow.startBinding!.elementId)!, to: nodeId.get(arrow.endBinding!.elementId)!, label: labelOf.get(arrow.id) ?? "" })),
    },
    /** Elements that make up the diagram (replaced when it's redrawn). */
    diagramIds,
    diagramBox: box(shapes),
    allBox: box(live),
  };
}

/** Moves a skeleton so its top-left corner lands at (x, y), and gives its ids a fresh prefix so repeated drawings never clash. */
function place(skeleton: Record<string, unknown>[], x: number, y: number) {
  const shapes = skeleton.filter((item) => item.type !== "arrow");
  const minX = Math.min(...shapes.map((item) => Number(item.x)));
  const minY = Math.min(...shapes.map((item) => Number(item.y)));
  const prefix = `ai${Date.now().toString(36)}-`;
  const id = (value: unknown) => `${prefix}${String(value)}`;
  return skeleton.map((item) => ({
    ...item,
    x: Number(item.x) - minX + x,
    y: Number(item.y) - minY + y,
    ...(item.id ? { id: id(item.id) } : {}),
    ...(item.start ? { start: { ...(item.start as object), id: id((item.start as { id: string }).id) } } : {}),
    ...(item.end ? { end: { ...(item.end as object), id: id((item.end as { id: string }).id) } } : {}),
  }));
}

type Draft = { skeleton: Record<string, unknown>[]; shapes: number; arrows: number };
export type CanvasDraftRequest = { prompt: string; mode: 'replace' | 'add'; current?: unknown };

export function CanvasAiPanel({ editor, request, onClose }: {
  editor: ExcalidrawImperativeAPI;
  request: (data: CanvasDraftRequest) => Promise<Draft>;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'replace' | 'add'>('replace');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<(Draft & { mode: 'replace' | 'add'; signature: string }) | null>(null);
  const hasDiagram = readDiagram(editor.getSceneElements()).diagram.nodes.length > 0;

  function signature() {
    return JSON.stringify(editor.getSceneElements().map(({ id, version, versionNonce }) => [id, version, versionNonce]));
  }

  async function generate() {
    if (!prompt.trim() || busy) return;
    const effective = hasDiagram ? mode : 'add';
    const baseline = signature();
    setBusy(true);
    setError('');
    setDraft(null);
    try {
      const current = effective === 'replace' ? readDiagram(editor.getSceneElements()).diagram : undefined;
      const result = await request({ prompt: prompt.trim(), mode: effective, current });
      setDraft({ ...result, mode: effective, signature: baseline });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not draft the diagram.');
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!draft) return;
    if (draft.mode === 'replace' && draft.signature !== signature()) {
      setError('The canvas changed while the draft was open. Generate a new draft to update it.');
      return;
    }
    const scene = readDiagram(editor.getSceneElements());
    const replace = draft.mode === 'replace' && scene.diagramBox;
    const x = replace ? replace.x : scene.allBox ? scene.allBox.right + 160 : 0;
    const y = replace ? replace.y : scene.allBox?.y ?? 0;
    const created = convertToExcalidrawElements(place(draft.skeleton, x, y) as Skeletons, { regenerateIds: false });
    const kept = editor.getSceneElements().filter((element) => !(replace && scene.diagramIds.has(element.id)));
    editor.updateScene({ elements: [...kept, ...created], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
    editor.scrollToContent(created, { fitToContent: true, animate: true });
    onClose();
  }

  return <section className="canvas-ai-panel" aria-label="Draw with AI">
    <div className="board-panel-heading"><h2><Sparkles size={16} /> Draw with AI</h2><button type="button" className="icon-button" aria-label="Close AI panel" onClick={onClose}><X size={16} /></button></div>
    {hasDiagram && <div className="canvas-ai-actions" role="group" aria-label="Diagram mode">
      <button type="button" className="button-secondary" aria-pressed={mode === 'replace'} onClick={() => { setMode('replace'); setDraft(null); }}>Change this diagram</button>
      <button type="button" className="button-secondary" aria-pressed={mode === 'add'} onClick={() => { setMode('add'); setDraft(null); }}>Add a new one</button>
    </div>}
    <label className="sr-only" htmlFor="canvas-ai-prompt">Describe the diagram</label>
    <textarea id="canvas-ai-prompt" rows={4} maxLength={4000} value={prompt} onChange={(event) => { setPrompt(event.target.value); setDraft(null); }} placeholder="Describe the flow or architecture to draw" />
    <p className="attachment-note">The prompt and current diagram labels are sent to OpenAI to draft the diagram.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {draft && <div className="canvas-ai-review">
      <p>{draft.shapes} shapes and {draft.arrows} arrows. {draft.mode === 'replace' ? 'Applying replaces the current diagram shapes.' : 'Applying places a new diagram beside the current drawing.'}</p>
      <ul>{draft.skeleton.flatMap((item) => {
        const label = item.label as { text?: unknown } | undefined;
        return item.type !== 'arrow' && typeof label?.text === 'string' ? [<li key={String(item.id)}>{label.text}</li>] : [];
      })}</ul>
      <div className="canvas-ai-actions"><button type="button" className="button-secondary" onClick={() => setDraft(null)}>Discard</button><button type="button" className="button-primary" onClick={apply}>Apply diagram</button></div>
    </div>}
    <button type="button" className="button-primary" disabled={busy || !prompt.trim()} onClick={() => void generate()}>{busy ? 'Drafting…' : 'Draft diagram'}</button>
  </section>;
}
