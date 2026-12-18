import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const SESSION_COOKIE = 'sprintpilot_session';
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function setSessionCookie(response: NextResponse, token: string) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function proxyApi(request: Request, path: string[], method: string, internalGoogleOAuth = false) {
  const googleOAuth = internalGoogleOAuth && method === 'POST' && path.length === 3 &&
    path[0] === 'google' && ['apps', 'login'].includes(path[1]!) && ['start', 'finish'].includes(path[2]!);
  if (!googleOAuth && !isAllowedPath(path, method)) return NextResponse.json({ message: 'Route not found.' }, { status: 404 });
  if (path[4] === 'google-export' && request.headers.get('X-SprintPilot-OAuth') !== 'export') {
    return NextResponse.json({ message: 'Invalid export request.' }, { status: 403 });
  }
  if (path.join('/') === 'auth/logout') {
    const response = NextResponse.json({ ok: true });
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  const base = process.env.BACKEND_BASE_URL ?? 'http://localhost:4005';
  const imageUpload = method === 'POST' && ((path.length === 5 && path[4] === 'images') || (path.length === 3 && path[2] === 'logo'));
  const contentType = request.headers.get('content-type');
  if (imageUpload && !contentType?.startsWith('multipart/form-data;')) {
    return NextResponse.json({ message: 'An image file is required.' }, { status: 400 });
  }
  let upstream: Response;
  try {
    const authorization = request.headers.get('authorization');
    const cookieToken = (await cookies()).get(SESSION_COOKIE)?.value;
    const headers = new Headers({ Accept: 'application/json' });
    if (imageUpload && contentType) headers.set('Content-Type', contentType);
    else if (request.method !== 'GET' && request.method !== 'HEAD') headers.set('Content-Type', 'application/json');
    if (authorization?.match(/^Bearer\s+\S+$/i)) headers.set('Authorization', authorization);
    else if (cookieToken) headers.set('Authorization', `Bearer ${cookieToken}`);
    const workspace = request.headers.get('x-workspace-id');
    if (workspace) headers.set('X-Workspace-Id', workspace);
    const options: RequestInit & { duplex?: 'half' } = {
      method,
      headers,
      ...(imageUpload ? { body: request.body, duplex: 'half' } : ['GET', 'HEAD', 'DELETE'].includes(method) ? {} : { body: await request.text() }),
      cache: 'no-store',
      signal: AbortSignal.timeout(path[0] === 'planning' ? 55_000 : imageUpload || path[6] === 'draft' ? 30_000 : path[0] === 'google' || path[4] === 'google-export' ? 16_000 : 10_000),
    };
    const endpoint = new URL(`/${path.map(encodeURIComponent).join('/')}`, base);
    if (path[2] === 'slack' && path[3] === 'channels') {
      const cursor = new URL(request.url).searchParams.get('cursor');
      if (cursor) endpoint.searchParams.set('cursor', cursor);
    }
    upstream = await fetch(endpoint, options);
  } catch {
    return NextResponse.json({ message: 'Could not reach the backend. Check that it is running.' }, { status: 503 });
  }

  if (upstream.status === 204) return new NextResponse(null, { status: 204 });
  const payload = await upstream.json().catch(() => ({ message: 'The backend returned an invalid response.' }));
  if (path[0] === 'auth' && path[1] === 'register' && upstream.ok) {
    const result = payload as { user?: unknown };
    return NextResponse.json({ user: result.user }, { status: upstream.status });
  }
  if (path[0] === 'auth' && path[1] === 'login' && upstream.ok) {
    const result = payload as { accessToken?: unknown; user?: unknown };
    if (typeof result.accessToken !== 'string' || !result.user) {
      return NextResponse.json({ message: 'The backend returned an invalid authentication response.' }, { status: 502 });
    }
    const response = NextResponse.json({ user: result.user, accessToken: result.accessToken }, { status: upstream.status });
    setSessionCookie(response, result.accessToken);
    return response;
  }
  return NextResponse.json(payload, {
    status: upstream.status,
    headers: path[0] === 'google' || path[4] === 'google-export' || path[4] === 'plan' ? { 'Cache-Control': 'no-store' } : undefined,
  });
}

function isAllowedPath(path: string[], method: string): boolean {
  if (path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1] ?? '')) {
    if (path.length === 4 && path[2] === 'backlog' && path[3] === 'rank') return method === 'POST';
    if (path.length === 5 && /^[\da-f]{24}$/i.test(path[3] ?? '')) {
      if (path[2] === 'sprints' && path[4] === 'plan') return ['GET', 'POST'].includes(method);
      if (path[2] === 'tasks' && path[4] === 'dependency') return method === 'PATCH';
    }
  }
  if (path[0] === 'google' && path[1] === 'apps') {
    if (path.length === 2) return ['GET', 'DELETE'].includes(method);
    return path.length === 3 && ['files', 'availability'].includes(path[2]!) && method === 'GET';
  }
  if (path.length === 5 && path[0] === 'projects' && path[2] === 'sprints' && path[4] === 'google-export')
    return method === 'POST' && /^[\da-f]{24}$/i.test(path[1]!) && /^[\da-f]{24}$/i.test(path[3]!);
  if (path.length === 2 && path[0] === 'slack' && path[1] === 'callback') return method === 'POST';
  if (path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1] ?? '') && path[2] === 'slack') {
    if (path.length === 3) return ['GET', 'PATCH', 'DELETE'].includes(method);
    return path.length === 4 && ((path[3] === 'authorize' && method === 'POST') || (path[3] === 'channels' && method === 'GET'));
  }
  if (path[0] === 'workspaces') {
    if (path.length === 1) return method === 'GET';
    return path.length === 2 && (path[1] === 'current' ? method === 'GET' : ['teams', 'invites', 'join', 'members'].includes(path[1] ?? '') && method === 'POST');
  }
  if (path.length === 5 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1] ?? '') && /^[\da-f]{24}$/i.test(path[3] ?? '') && method === 'PATCH' &&
    ((path[2] === 'tasks' && path[4] === 'assignee') || (path[2] === 'sprints' && path[4] === 'leader'))) return true;
  if (path[0] === 'planning') return path.length === 2 && ['draft', 'apply'].includes(path[1] ?? '') && method === 'POST';
  if (path[0] === 'projects' && path[1] && /^[\da-f]{24}$/i.test(path[1]) && path[2] === 'canvases' &&
    ['project', 'sprint', 'task'].includes(path[3] ?? '') && /^[\da-f]{24}$/i.test(path[4] ?? '')) {
    if (path.length === 5) return method === 'GET' || method === 'POST';
    if (path.length === 6 && /^[\da-f]{24}$/i.test(path[5] ?? '')) return ['GET', 'PATCH', 'DELETE'].includes(method);
    if (path.length === 7 && /^[\da-f]{24}$/i.test(path[5] ?? '') && path[6] === 'draft') return method === 'POST';
    return false;
  }
  if (path.length === 2 && path[0] === 'auth' && ['login', 'register'].includes(path[1]!) && method === 'POST') return true;
  if (path.length === 2 && path[0] === 'auth' && path[1] === 'logout' && method === 'POST') return true;
  if (path.length === 2 && path[0] === 'auth' && path[1] === 'me' && method === 'GET') return true;
  if (path.length === 1 && path[0] === 'projects' && ['GET', 'POST'].includes(method)) return true;
  if (path.length === 2 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) && ['GET', 'PATCH', 'DELETE'].includes(method)) return true;
  if (path.length === 3 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) && path[2] === 'logo' && method === 'POST') return true;
  if (path.length === 3 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) && ['features', 'links'].includes(path[2]!) && method === 'POST') return true;
  if (path.length === 3 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    ['sprints', 'tasks'].includes(path[2]!) && ['GET', 'POST'].includes(method)) return true;
  if (path.length === 4 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    path[2] === 'links' && /^[\da-f]{24}$/i.test(path[3]!) && ['PATCH', 'DELETE'].includes(method)) return true;
  if (path.length === 4 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    path[2] === 'features' && /^[\da-f]{24}$/i.test(path[3]!) && method === 'PATCH') return true;
  if (path.length === 4 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    ['tasks', 'sprints'].includes(path[2]!) && /^[\da-f]{24}$/i.test(path[3]!) && method === 'PATCH') return true;
  if (path.length === 4 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    path[2] === 'sprints' && path[3] === 'order' && method === 'PATCH') return true;
  if (path.length === 5 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    ['sprints', 'tasks'].includes(path[2]!) && /^[\da-f]{24}$/i.test(path[3]!) && path[4] === 'images' && method === 'POST') return true;
  return path.length === 5 && path[0] === 'projects' && /^[\da-f]{24}$/i.test(path[1]!) &&
    ['tasks', 'features'].includes(path[2]!) && /^[\da-f]{24}$/i.test(path[3]!) && path[4] === 'comments' && method === 'POST';
}
