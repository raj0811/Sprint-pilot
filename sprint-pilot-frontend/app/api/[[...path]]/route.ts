import { proxyApi } from '@/lib/api/proxy';

type RouteContext = { params: Promise<{ path?: string[] }> };

async function handle(request: Request, context: RouteContext) {
  const { path = [] } = await context.params;
  return proxyApi(request, path, request.method);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
