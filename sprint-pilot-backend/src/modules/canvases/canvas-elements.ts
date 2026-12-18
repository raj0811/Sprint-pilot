import { BadRequestException } from '@nestjs/common';
import type { CanvasElement } from '../../database/schema/canvas.schema.js';
import {
  objectBody,
  requiredText,
} from '../../common/validation/request-fields.js';

function coordinate(value: unknown): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > 100_000
  ) {
    throw new BadRequestException('Canvas coordinates are out of range.');
  }
  return value;
}

export function canvasElements(value: unknown): CanvasElement[] {
  if (!Array.isArray(value) || value.length > 200) {
    throw new BadRequestException('A canvas supports up to 200 elements.');
  }
  const ids = new Set<string>();
  let pointCount = 0;
  return value.map((item) => {
    const { id, kind, x, y, w, h, text, points } = objectBody(item);
    if (
      typeof id !== 'string' ||
      !/^[a-z\d-]{1,48}$/i.test(id) ||
      ids.has(id)
    ) {
      throw new BadRequestException(
        'Canvas elements must have unique identifiers.',
      );
    }
    ids.add(id);
    if (
      kind !== 'rectangle' &&
      kind !== 'ellipse' &&
      kind !== 'arrow' &&
      kind !== 'pen' &&
      kind !== 'text'
    ) {
      throw new BadRequestException('Unsupported canvas element.');
    }
    const element: CanvasElement = {
      id,
      kind,
      x: coordinate(x),
      y: coordinate(y),
      w: coordinate(w),
      h: coordinate(h),
    };
    if (kind === 'text') element.text = requiredText(text, 'Text', 250);
    if (kind === 'pen') {
      if (
        !Array.isArray(points) ||
        points.length < 2 ||
        points.length > 200 ||
        pointCount + points.length > 2000
      ) {
        throw new BadRequestException(
          'The canvas has too many freehand points.',
        );
      }
      pointCount += points.length;
      element.points = points.map((point) => {
        const { x, y } = objectBody(point);
        return { x: coordinate(x), y: coordinate(y) };
      });
    }
    return element;
  });
}
