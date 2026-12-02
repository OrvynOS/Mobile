import { API_URL } from "./config";

/** The session token (set by the session provider), sent as `Authorization: Bearer`. */
let token: string | null = null;
export const setApiToken = (value: string | null) => {
  token = value;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Called when the API says the session is gone (expired / signed out elsewhere). */
let onUnauthorized: (() => void) | null = null;
export const setUnauthorizedHandler = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method ?? (init.body === undefined ? "GET" : "POST"),
      headers: {
        accept: "application/json",
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, "Can't reach Orvyn. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status})`);
  }
  return data as T;
}

/** POST a local file's bytes as the body (Social images): the server reads the type from the bytes. */
export async function uploadFile<T>(path: string, fileUri: string, mime: string): Promise<T> {
  let res: Response;
  try {
    const blob = await (await fetch(fileUri)).blob();
    res = await fetch(`${API_URL}${path}`, { method: "POST", headers: { accept: "application/json", "content-type": mime, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: blob });
  } catch {
    throw new ApiError(0, "Can't reach Orvyn. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) {
    if (res.status === 401 && token) onUnauthorized?.();
    throw new ApiError(res.status, data?.error ?? `Upload failed (${res.status})`);
  }
  return data as T;
}
