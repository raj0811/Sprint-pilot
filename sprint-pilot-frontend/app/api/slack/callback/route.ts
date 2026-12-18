import { NextResponse } from 'next/server';
import { proxyApi } from '@/lib/api/proxy';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const callback = new Request(request.url, {
    method: 'POST',
    body: JSON.stringify({ state: searchParams.get('state'), code: searchParams.get('code'), error: searchParams.get('error') }),
  });
  const response = await proxyApi(callback, ['slack', 'callback'], 'POST');
  const dashboard = new URL('/dashboard', request.url);
  if (response.ok) {
    const { projectId, status } = await response.json() as { projectId?: string; status?: string };
    if (projectId && /^[a-f0-9]{24}$/.test(projectId)) dashboard.searchParams.set('project', projectId);
    dashboard.searchParams.set('slack', status ?? 'error');
  } else {
    dashboard.searchParams.set('slack', response.status === 401 ? 'session-expired' : 'error');
  }
  return new NextResponse(null, {
    status: 303,
    headers: { Location: dashboard.pathname + dashboard.search, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
}
