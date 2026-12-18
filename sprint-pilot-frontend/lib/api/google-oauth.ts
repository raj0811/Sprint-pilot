import 'server-only';
import { createHash } from 'node:crypto';

export const googleFlowCookie = 'sprintpilot_google_flow';
export const googleFlowPath = '/api/google/callback';
export const googleFlowLifetime = 600;

export function digest(value: string) {
  return createHash('sha256').update(value).digest('base64url');
}
