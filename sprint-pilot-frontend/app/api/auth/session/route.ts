import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { proxyApi, SESSION_COOKIE, setSessionCookie } from '@/lib/api/proxy';

const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: Request) {
  if (request.headers.get('X-SprintPilot-Session') !== 'browser') {
    return NextResponse.json({ message: 'Invalid session request.' }, { status: 403, headers });
  }
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token
    ? NextResponse.json({ accessToken: token }, { headers })
    : NextResponse.json({ message: 'Sign in first.' }, { status: 401, headers });
}

export async function POST(request: Request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (request.headers.get('X-SprintPilot-Session') !== 'browser' || !token) {
    return NextResponse.json({ message: 'Invalid session request.' }, { status: 403, headers });
  }
  const identity = await proxyApi(request, ['auth', 'me'], 'GET');
  if (!identity.ok) return NextResponse.json({ message: 'Invalid session.' }, { status: identity.status, headers });
  const response = NextResponse.json({ ok: true }, { headers });
  setSessionCookie(response, token);
  return response;
}
