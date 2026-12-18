import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { digest, googleFlowCookie, googleFlowPath } from '@/lib/api/google-oauth';
import { proxyApi, SESSION_COOKIE, setSessionCookie } from '@/lib/api/proxy';

type Flow = {
  mode?: 'apps' | 'login'; state?: string; verifier?: string; expires?: number; binding?: string;
};

export async function GET(request: Request) {
  const jar = await cookies();
  const query = new URL(request.url).searchParams;
  let flow: Flow = {};
  try {
    const parsed: unknown = JSON.parse(jar.get(googleFlowCookie)?.value ?? '{}');
    if (parsed && typeof parsed === 'object') flow = parsed as Flow;
  } catch {
    // An unreadable cookie is treated as an expired flow.
  }
  const session = jar.get(SESSION_COOKIE)?.value;
  const destination = flow.mode === 'apps' ? '/dashboard/connections' : '/login';
  const code = query.get('code');
  const state = query.get('state');
  let target = destination + '?google=expired';
  let accessToken: string | undefined;
  if ((flow.mode === 'apps' || flow.mode === 'login') && state && flow.state === state && flow.verifier &&
    (flow.expires ?? 0) > Date.now() && (flow.mode === 'login' || (session && digest(session) === flow.binding))) {
    target = destination + '?google=cancelled';
    if (code && !query.has('error')) {
      const callback = new Request(request.url, {
        method: 'POST', body: JSON.stringify({ code, verifier: flow.verifier }),
      });
      const response = await proxyApi(callback, ['google', flow.mode, 'finish'], 'POST', true);
      target = destination + '?google=' + (response.status === 409 && flow.mode === 'login'
        ? 'link-required'
        : response.status === 403 && flow.mode === 'apps' ? 'denied' : 'error');
      if (response.ok && flow.mode === 'apps') target = destination + '?google=connected';
      if (response.ok && flow.mode === 'login') {
        const result = await response.json().catch(() => null) as { accessToken?: unknown } | null;
        if (typeof result?.accessToken === 'string') {
          accessToken = result.accessToken;
          target = '/dashboard';
        }
      }
    }
  }
  const redirect = new NextResponse(null, {
    status: 303,
    headers: { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
  redirect.cookies.set(googleFlowCookie, '', { path: googleFlowPath, maxAge: 0 });
  if (accessToken) setSessionCookie(redirect, accessToken);
  return redirect;
}
