import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { digest, googleFlowCookie, googleFlowLifetime, googleFlowPath } from '@/lib/api/google-oauth';
import { proxyApi, SESSION_COOKIE } from '@/lib/api/proxy';

export async function POST(request: Request) {
  if (request.headers.get('X-SprintPilot-OAuth') !== 'start') {
    return NextResponse.json({ message: 'Invalid authorization request.' }, { status: 403 });
  }
  const input: unknown = await request.json().catch(() => null);
  const mode = input && typeof input === 'object' && 'mode' in input ? input.mode : undefined;
  if (mode !== 'login' && mode !== 'apps') {
    return NextResponse.json({ message: 'Choose Google sign-in or app access.' }, { status: 400 });
  }
  const session = (await cookies()).get(SESSION_COOKIE)?.value;
  if (mode === 'apps' && !session) {
    return NextResponse.json({ message: 'Sign in to connect Google apps.' }, { status: 401 });
  }
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const body = JSON.stringify({ state, challenge: digest(verifier) });
  const response = await proxyApi(new Request(request.url, { method: 'POST', body }), ['google', mode, 'start'], 'POST', true);
  if (!response.ok) {
    return NextResponse.json({ message: response.status === 503 ? 'Google sign-in and connections are unavailable. Check the Google configuration.' : 'Could not start Google authorization.' }, { status: response.status });
  }
  response.cookies.set(googleFlowCookie, JSON.stringify({
    state, verifier, mode, expires: Date.now() + googleFlowLifetime * 1000,
    binding: mode === 'apps' && session ? digest(session) : undefined,
  }), {
    path: googleFlowPath, httpOnly: true, sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', maxAge: googleFlowLifetime,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
