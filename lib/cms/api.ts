import axios, {
  AxiosHeaders,
  type AxiosError,
  type InternalAxiosRequestConfig,
} from "axios";
import {
  clearAdminSession,
  ensureAdminToken,
  getAdminToken,
  refreshAdminToken,
} from "@/lib/cms/auth";
import { RequestError } from "@/lib/cms/error";

type ErrorPayload = {
  message?: string;
  code?: string;
  details?: unknown;
};

type RetriableRequest = InternalAxiosRequestConfig & {
  retried?: boolean;
  accessToken?: string | null;
};

async function readErrorPayload(
  raw: unknown,
): Promise<ErrorPayload | undefined> {
  if (typeof Blob !== "undefined" && raw instanceof Blob) {
    try {
      const text = await raw.text();
      if (!text) return undefined;
      const parsed: unknown = JSON.parse(text);
      return parsed && typeof parsed === "object"
        ? (parsed as ErrorPayload)
        : undefined;
    } catch {
      return undefined;
    }
  }
  if (raw && typeof raw === "object") return raw as ErrorPayload;
  return undefined;
}

export function createIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const client = axios.create({
  baseURL: "/api/v1",
  timeout: 30_000,
  headers: { "Cache-Control": "no-cache" },
});

client.interceptors.request.use(async (config: RetriableRequest) => {
  const token =
    getAdminToken() ||
    (typeof window !== "undefined" ? await ensureAdminToken() : null);
  config.accessToken = token;
  if (token) config.headers.set("Authorization", `Bearer ${token}`);
  return config;
});

client.interceptors.response.use(
  undefined,
  async (error: AxiosError<ErrorPayload | Blob>) => {
    if (axios.isCancel(error)) return Promise.reject(error);
    const config = error.config as RetriableRequest | undefined;
    const token = config?.accessToken;
    if (
      error.response?.status === 401 &&
      config &&
      !config.retried &&
      token &&
      typeof window !== "undefined"
    ) {
      config.retried = true;
      const refreshed = await refreshAdminToken(token);
      if (refreshed) {
        config.headers.set("Authorization", `Bearer ${refreshed}`);
        return client(config);
      }
    }
    if (
      error.response?.status === 401 &&
      typeof window !== "undefined" &&
      (!token || getAdminToken() === token)
    ) {
      clearAdminSession();
      window.dispatchEvent(new CustomEvent("ryno:admin_unauthorized"));
    }
    const data = await readErrorPayload(error.response?.data);
    // A reset (or new) account must set its own password first. The change form needs the current
    // (temporary) password, so sign out: signing in again leads straight to that form.
    if (
      error.response?.status === 403 &&
      data?.code === "PASSWORD_CHANGE_REQUIRED" &&
      typeof window !== "undefined"
    ) {
      clearAdminSession();
      window.dispatchEvent(
        new CustomEvent("ryno:admin_unauthorized", {
          detail: { reason: "PASSWORD_CHANGE_REQUIRED" },
        }),
      );
    }
    throw new RequestError(
      data?.message ||
        (error.response
          ? `Request failed (${error.response.status}). Try again.`
          : "Could not connect. Try again."),
      data?.code || "REQUEST_FAILED",
      data?.details ?? null,
    );
  },
);

export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new AxiosHeaders();
  new Headers(options.headers).forEach((value, key) => headers.set(key, value));
  if (
    options.body &&
    !(options.body instanceof FormData) &&
    !headers.has("Content-Type")
  )
    headers.set("Content-Type", "application/json");
  const response = await client<T>({
    url: path,
    method: options.method,
    data: options.body,
    headers,
    signal: options.signal ?? undefined,
  });
  return response.status === 204 ? (undefined as T) : response.data;
}

export async function downloadResponse(path: string) {
  return client<Blob>({ url: path, responseType: "blob" });
}

export function post<T>(path: string, body: unknown = {}, idempotent = false) {
  return api<T>(path, {
    method: "POST",
    body: JSON.stringify(body),
    headers: idempotent
      ? { "Idempotency-Key": createIdempotencyKey() }
      : undefined,
  });
}
