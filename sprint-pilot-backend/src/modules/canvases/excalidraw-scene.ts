import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { objectBody } from '../../common/validation/request-fields.js';

export const MAX_SCENE_BYTES = 8 * 1024 * 1024;
const elementTypes = new Set([
  'rectangle',
  'diamond',
  'ellipse',
  'arrow',
  'line',
  'freedraw',
  'text',
  'image',
  'frame',
  'magicframe',
  'embeddable',
  'iframe',
]);
const raster =
  /^data:image\/(png|jpeg|webp|gif|avif|bmp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z\d+/]+={0,2}$/;

export function excalidrawScene(value: unknown) {
  const scene = objectBody(value);
  if (Buffer.byteLength(JSON.stringify(scene)) > MAX_SCENE_BYTES) {
    throw new PayloadTooLargeException(
      'This canvas is too large to save. Try removing large images.',
    );
  }
  if (!Array.isArray(scene.elements) || scene.elements.length > 5000) {
    throw new BadRequestException('Invalid canvas elements.');
  }
  const ids = new Set<string>();
  const elements = scene.elements.map((value: unknown) => {
    const item = objectBody(value);
    if (
      typeof item.id !== 'string' ||
      item.id.length > 128 ||
      !item.id ||
      ids.has(item.id) ||
      typeof item.type !== 'string' ||
      !elementTypes.has(item.type) ||
      ![item.x, item.y, item.width, item.height].every(
        (n) => typeof n === 'number' && Number.isFinite(n),
      )
    ) {
      throw new BadRequestException('Invalid canvas element.');
    }
    ids.add(item.id);
    if (typeof item.link === 'string' && !/^https?:\/\//i.test(item.link)) {
      return { ...item, link: null };
    }
    return item;
  });
  const files = objectBody(scene.files);
  const images: Record<string, unknown> = {};
  for (const [id, value] of Object.entries(files)) {
    const file = objectBody(value);
    if (
      !/^[\da-z-]{1,128}$/i.test(id) ||
      file.id !== id ||
      typeof file.dataURL !== 'string' ||
      !raster.test(file.dataURL) ||
      file.mimeType !== file.dataURL.slice(5, file.dataURL.indexOf(';'))
    ) {
      throw new BadRequestException(
        'Canvas images must be supported raster files.',
      );
    }
    images[id] = {
      id,
      mimeType: file.mimeType,
      dataURL: file.dataURL,
      created: typeof file.created === 'number' ? file.created : 0,
    };
  }
  for (const element of elements) {
    if (
      element.type === 'image' &&
      typeof element.fileId === 'string' &&
      !Object.hasOwn(images, element.fileId)
    ) {
      throw new BadRequestException('A canvas image is missing its file.');
    }
  }
  const background =
    typeof scene.viewBackgroundColor === 'string' &&
    /^(#[\da-f]{3,8}|transparent)$/i.test(scene.viewBackgroundColor)
      ? scene.viewBackgroundColor
      : '#ffffff';
  return { elements, files: images, viewBackgroundColor: background };
}
