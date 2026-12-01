const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

function resolveApiBaseUrl(): string {
  if (typeof window === "undefined") return API_BASE_URL;
  try {
    const parsed = new URL(API_BASE_URL);
    const loopback = new Set(["localhost", "127.0.0.1"]);
    if (loopback.has(parsed.hostname) && loopback.has(window.location.hostname)) {
      parsed.hostname = window.location.hostname;
      return parsed.toString().replace(/\/$/, "");
    }
  } catch {
    // Fall back to configured API_BASE_URL if parsing fails.
  }
  return API_BASE_URL;
}

export function apiUrl(path: string): string {
  return `${resolveApiBaseUrl()}${path.startsWith("/") ? path : `/${path}`}`;
}

export class ApiRequestError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

async function request<T>(
  path: string,
  method: "GET" | "POST" | "PUT" | "PATCH",
  body?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      method,
      ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" } }),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      credentials: "include",
      cache: "no-store",
    });
  } catch {
    throw new Error("The PackPilot API could not be reached.");
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status}).`;
    try {
      const payload: unknown = await response.json();
      if (
        typeof payload === "object" &&
        payload !== null &&
        "detail" in payload
      ) {
        if (typeof payload.detail === "string") {
          detail = payload.detail;
        } else if (Array.isArray(payload.detail)) {
          const first = payload.detail.find(
            (item): item is { msg: string } =>
              typeof item === "object" &&
              item !== null &&
              "msg" in item &&
              typeof item.msg === "string",
          );
          if (first) detail = first.msg;
        }
      }
    } catch {
      // Some API errors do not include a JSON body.
    }
    throw new ApiRequestError(detail, response.status);
  }

  return response.json() as Promise<T>;
}

export function apiGet<T>(path: string): Promise<T> {
  return request<T>(path, "GET");
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, "POST", body);
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, "PUT", body);
}

export function apiPatch<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, "PATCH", body);
}
