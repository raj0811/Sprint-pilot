export type Point = { x: number; y: number };
export type DrawingTool = 'rectangle' | 'ellipse' | 'arrow' | 'pen' | 'text';
export type Element = Point & {
  id: string;
  kind: DrawingTool;
  w: number;
  h: number;
  text?: string;
  points?: Point[];
};
export type ExcalidrawScene = { elements: readonly unknown[]; files: Record<string, unknown>; viewBackgroundColor: string };
export type CanvasSummary = { _id: string; title: string; revision: number; previewSvg?: string; updatedAt?: string };
export type CanvasDocument = CanvasSummary & { elements: Element[]; scene?: ExcalidrawScene };
export type CanvasUpdate = Pick<CanvasSummary, '_id' | 'title' | 'revision' | 'previewSvg'> & { scene: ExcalidrawScene };
