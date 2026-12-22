const TOKEN_KEY = 'sprintpilot_access_token';
const sessionHeaders = { 'X-SprintPilot-Session': 'browser' };

async function accessToken(): Promise<string | null> {
  const stored = window.localStorage.getItem(TOKEN_KEY);
  if (stored) return stored;

  // Google OAuth completes on the server and establishes a session cookie.
  const response = await fetch('/api/auth/session', { headers: sessionHeaders, cache: 'no-store' });
  if (!response.ok) return null;
  const { accessToken: token } = await response.json() as { accessToken?: string };
  if (!token) return null;
  window.localStorage.setItem(TOKEN_KEY, token);
  return token;
}

export async function establishSession(token: string) {
  const response = await fetch('/api/auth/session', {
    method: 'POST', headers: { ...sessionHeaders, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) throw new Error('Could not establish your session. Please try again.');
  window.localStorage.setItem(TOKEN_KEY, token);
}

export async function backendFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const configured = process.env.NEXT_PUBLIC_BACKEND_BASE_URL ?? 'http://localhost:4005';
  const origin = new URL(configured);
  const url = new URL(path, origin);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password ||
    (configured !== origin.origin && configured !== origin.origin + '/') || url.origin !== origin.origin) {
    throw new Error('Invalid backend API URL.');
  }

  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const anonymous = path === '/auth/login' || path === '/auth/register';
  const token = anonymous ? null : await accessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(url, { ...init, headers, cache: 'no-store', credentials: 'omit', redirect: 'error' });
  if (!anonymous && response.status === 401 && window.localStorage.getItem(TOKEN_KEY) === token) {
    window.localStorage.removeItem(TOKEN_KEY);
    await fetch('/api/auth/logout', { method: 'POST' });
  }
  return response;
}
