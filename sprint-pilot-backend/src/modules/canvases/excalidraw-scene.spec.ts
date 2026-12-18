import { excalidrawScene } from './excalidraw-scene.js';

describe('Excalidraw scene validation', () => {
  const base = {
    id: 'shape-1',
    type: 'rectangle',
    x: 0,
    y: 10,
    width: 80,
    height: 40,
    version: 2,
  };
  const image = { ...base, id: 'image-1', type: 'image', fileId: 'file-1' };
  const file = {
    id: 'file-1',
    mimeType: 'image/png',
    dataURL: 'data:image/png;base64,YQ==',
    created: 1,
  };

  it('keeps editable Excalidraw geometry and referenced raster files', () => {
    expect(
      excalidrawScene({
        elements: [base, image],
        files: { 'file-1': file },
        viewBackgroundColor: '#fafafa',
      }),
    ).toEqual({
      elements: [base, image],
      files: { 'file-1': file },
      viewBackgroundColor: '#fafafa',
    });
  });

  it('rejects duplicate elements and images with missing files', () => {
    expect(() =>
      excalidrawScene({ elements: [base, base], files: {} }),
    ).toThrow('Invalid canvas element');
    expect(() => excalidrawScene({ elements: [image], files: {} })).toThrow(
      'missing its file',
    );
  });

  it('strips unsupported links and rejects unsafe file types', () => {
    const { elements } = excalidrawScene({
      elements: [{ ...base, link: 'javascript:alert(1)' }],
      files: {},
    });
    expect(elements[0]).toMatchObject({ link: null });
    expect(() =>
      excalidrawScene({
        elements: [image],
        files: { 'file-1': { ...file, mimeType: 'text/html' } },
      }),
    ).toThrow('supported raster files');
  });
});
