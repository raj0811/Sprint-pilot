import { BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';

type JsonObject = Record<string, unknown>;

export function objectBody(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new BadRequestException('Request body must be an object.');
  return value as JsonObject;
}

export function requiredText(
  value: unknown,
  field: string,
  max: number,
): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max)
    throw new BadRequestException(
      `${field} is required and must be at most ${max} characters.`,
    );
  return value.trim();
}

export function optionalText(
  value: unknown,
  field: string,
  max: number,
): string {
  if (value === undefined || value === null) return '';
  if (typeof value !== 'string' || value.trim().length > max)
    throw new BadRequestException(
      `${field} must be at most ${max} characters.`,
    );
  return value.trim();
}

export function objectId(value: unknown, field = 'id'): Types.ObjectId {
  if (typeof value !== 'string' || !/^[\da-f]{24}$/i.test(value))
    throw new BadRequestException(`${field} must be a valid identifier.`);
  return new Types.ObjectId(value);
}

export function optionalDate(value: unknown, field: string): Date | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new BadRequestException(`${field} must use YYYY-MM-DD format.`);
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value)
    throw new BadRequestException(`${field} is not a valid date.`);
  return date;
}

export function validateDateOrder(
  startDate?: Date | null,
  endDate?: Date | null,
) {
  if (startDate && endDate && startDate > endDate) {
    throw new BadRequestException('endDate must be on or after startDate.');
  }
}

export function optionalChoice<const T extends readonly string[]>(
  value: unknown,
  field: string,
  choices: T,
  fallback: T[number],
): T[number] {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string' || !choices.includes(value))
    throw new BadRequestException(
      `${field} must be one of: ${choices.join(', ')}.`,
    );
  return value;
}
