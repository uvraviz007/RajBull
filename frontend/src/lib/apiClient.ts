export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    details?: unknown,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message?: string;
  data?: T;
}

const API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5001/api").replace(/\/$/, "");

type CsrfScope = "customer" | "admin";

// Kept strictly in memory (never localStorage or sessionStorage), scoped by auth boundary.
const inMemoryCsrfTokens: Record<CsrfScope, string | null> = {
  customer: null,
  admin: null,
};

function getScopeForPath(path: string): CsrfScope {
  return path.startsWith("/admin") ? "admin" : "customer";
}

export function setInMemoryCsrfToken(token: string | null, scope?: CsrfScope): void {
  if (scope) {
    inMemoryCsrfTokens[scope] = token;
    return;
  }
  inMemoryCsrfTokens.customer = token;
  inMemoryCsrfTokens.admin = token;
}

export async function fetchCsrfToken(scope: CsrfScope = "customer"): Promise<string> {
  const endpoint = scope === "admin" ? "/admin/auth/csrf" : "/auth/csrf";
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  const payload = (await response.json()) as {
    success?: boolean;
    data?: { csrfToken?: string };
    message?: string;
  };

  if (!response.ok || !payload.data?.csrfToken) {
    throw new ApiClientError(
      payload.message ?? "Unable to initialize security token",
      response.status,
      "CSRF_FETCH_FAILED",
    );
  }

  inMemoryCsrfTokens[scope] = payload.data.csrfToken;
  return payload.data.csrfToken;
}

async function performRequest<T>(
  path: string,
  options: RequestInit & { skipCsrfRetry?: boolean } = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const isStateChanging = ["POST", "PUT", "PATCH", "DELETE"].includes(method);
  const scope = getScopeForPath(path);

  if (isStateChanging && !inMemoryCsrfTokens[scope]) {
    await fetchCsrfToken(scope);
  }

  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (isStateChanging && inMemoryCsrfTokens[scope]) {
    headers.set("X-CSRF-Token", inMemoryCsrfTokens[scope]!);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    method,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    code?: string;
    details?: unknown;
    data?: { csrfToken?: string };
  };

  if (payload.data && typeof payload.data === "object" && payload.data.csrfToken) {
    inMemoryCsrfTokens[scope] = payload.data.csrfToken;
  }

  if (!response.ok) {
    if (
      response.status === 403 &&
      payload.code === "CSRF_INVALID" &&
      !options.skipCsrfRetry &&
      isStateChanging
    ) {
      await fetchCsrfToken(scope);
      return performRequest<T>(path, { ...options, skipCsrfRetry: true });
    }

    const retryAfterHeader = response.headers.get("Retry-After");
    const retryAfterSeconds =
      retryAfterHeader && /^\d+$/.test(retryAfterHeader.trim())
        ? Number(retryAfterHeader.trim())
        : undefined;

    throw new ApiClientError(
      payload.message ?? "Request failed",
      response.status,
      payload.code ?? "REQUEST_FAILED",
      payload.details,
      retryAfterSeconds,
    );
  }

  return payload as T;
}

export async function downloadProtectedBlob(path: string): Promise<{
  blob: Blob;
  filename: string | null;
}> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!response.ok) {
    const errPayload = (await response.json().catch(() => ({}))) as {
      message?: string;
      code?: string;
    };
    throw new ApiClientError(
      errPayload.message ?? "Unable to download file",
      response.status,
      errPayload.code ?? "DOWNLOAD_FAILED",
    );
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  const blob = await response.blob();
  return { blob, filename: match?.[1] ?? null };
}

export const apiClient = {
  get<T>(
    path: string,
    headers?: Record<string, string>,
    options?: { signal?: AbortSignal },
  ): Promise<T> {
    return performRequest<T>(path, { method: "GET", headers, signal: options?.signal });
  },
  post<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, {
      method: "POST",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },
  put<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, {
      method: "PUT",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },
  patch<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, {
      method: "PATCH",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },
  delete<T>(path: string, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, { method: "DELETE", headers });
  },
};
