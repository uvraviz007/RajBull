export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(message: string, status: number, code = "API_ERROR", details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message?: string;
  data?: T;
}

const API_BASE_URL =
  (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:5001/api").replace(/\/$/, "");

// Kept strictly in memory (never localStorage or sessionStorage).
let inMemoryCsrfToken: string | null = null;

export function setInMemoryCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export async function fetchCsrfToken(): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/auth/csrf`, {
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

  inMemoryCsrfToken = payload.data.csrfToken;
  return inMemoryCsrfToken;
}

async function performRequest<T>(
  path: string,
  options: RequestInit & { skipCsrfRetry?: boolean } = {},
): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const isStateChanging = ["POST", "PUT", "PATCH", "DELETE"].includes(method);

  if (isStateChanging && !inMemoryCsrfToken) {
    await fetchCsrfToken();
  }

  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (isStateChanging && inMemoryCsrfToken) {
    headers.set("X-CSRF-Token", inMemoryCsrfToken);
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
    inMemoryCsrfToken = payload.data.csrfToken;
  }

  if (!response.ok) {
    if (
      response.status === 403 &&
      payload.code === "CSRF_INVALID" &&
      !options.skipCsrfRetry &&
      isStateChanging
    ) {
      await fetchCsrfToken();
      return performRequest<T>(path, { ...options, skipCsrfRetry: true });
    }

    throw new ApiClientError(
      payload.message ?? "Request failed",
      response.status,
      payload.code ?? "REQUEST_FAILED",
      payload.details,
    );
  }

  return payload as T;
}

export const apiClient = {
  get<T>(path: string, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, { method: "GET", headers });
  },
  post<T>(path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    return performRequest<T>(path, {
      method: "POST",
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  },
};
