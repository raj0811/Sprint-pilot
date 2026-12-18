import "server-only";

export class BackendApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "BackendApiError";
  }
}

function backendOrigin(): string {
  const configured = process.env.BACKEND_BASE_URL ?? "http://localhost:4005";
  const url = URL.parse(configured);
  if (!url || !["http:", "https:"].includes(url.protocol) ||
      (configured !== url.origin && configured !== url.origin + "/")) {
    throw new Error("BACKEND_BASE_URL must be an HTTP(S) origin.");
  }
  return url.origin;
}

async function backendJson(path: `/api/v1/${string}`, init: RequestInit = {}): Promise<unknown> {
  const origin = backendOrigin();
  const url = new URL(path, origin);
  if (url.origin !== origin || !url.pathname.startsWith("/api/v1/")) {
    throw new Error("Invalid backend API path.");
  }

  let response: Response;
  try {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    const timeout = AbortSignal.timeout(5000);
    response = await fetch(url, {
      ...init,
      headers,
      cache: "no-store",
      redirect: "error",
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    });
  } catch {
    throw new BackendApiError("Could not reach the backend.");
  }

  const requestId = response.headers.get("X-Request-Id") ?? undefined;
  if (!response.ok) {
    throw new BackendApiError("The backend request failed.", response.status, requestId);
  }
  try {
    return await response.json();
  } catch {
    throw new BackendApiError("The backend returned an invalid response.", response.status, requestId);
  }
}

export async function getBackendHealth(): Promise<{ status: "ok" }> {
  const body = await backendJson("/api/v1/health");
  if (typeof body !== "object" || body === null || !("status" in body) || body.status !== "ok") {
    throw new BackendApiError("The backend returned an invalid health response.");
  }
  return { status: "ok" };
}
