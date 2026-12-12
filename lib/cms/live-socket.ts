"use client";
import { useEffect, useRef, useState } from "react";
import { getAdminToken, refreshAdminToken } from "@/lib/cms/auth";

/**
 * The Next.js `/api/v1` proxy can't carry WebSockets, so the browser connects directly to the
 * configured backend WS origin (`NEXT_PUBLIC_BACKEND_WS_URL`, e.g. `wss://api.example.com`).
 * When unset, live sockets stay `"off"` and screens fall back cleanly to REST polling without
 * embedding any hardcoded host/IP in the client bundle.
 */
function resolveWsBase(): string | null {
  const raw = (process.env.NEXT_PUBLIC_BACKEND_WS_URL || "").trim();
  if (!raw || !/^wss?:\/\//i.test(raw)) return null;
  return raw.replace(/\/+$/, "");
}

const WS_BASE = resolveWsBase();

export type LiveStatus = "connecting" | "live" | "off";
export type LiveFrame = { type: string } & Record<string, unknown>;

const PING_MS = 25_000;
const TOKEN_CHECK_MS = 15_000;
const MAX_BACKOFF_MS = 30_000;

/**
 * One backend socket (API_CONTRACTS §7.1): the token goes in the first message, never the URL; the server
 * answers with a "snapshot", then live events. Reconnects with backoff after drops; after a 4401 it renews
 * the token once and stops if access is still refused (for example an admin without support.manage).
 * Also listens to `ryno:admin_token_refreshed` so open sockets re-authenticate immediately and sockets
 * closed by a role-permission rotation reconnect with the rotated token.
 */
export function useLiveSocket(
  path: string,
  enabled: boolean,
  onFrame: (frame: LiveFrame) => void,
  onReconnect?: () => void,
): LiveStatus {
  const [status, setStatus] = useState<LiveStatus>("off");
  const handlers = useRef({ onFrame, onReconnect });
  useEffect(() => {
    handlers.current = { onFrame, onReconnect };
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStatus("off");
      return;
    }
    let socket: WebSocket | null = null;
    let stopped = false;
    let attempt = 0;
    let opened = 0;
    let renewed = false;
    let revokedClosed = false;
    let sentTokenRef = "";
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const timers: ReturnType<typeof setInterval>[] = [];

    const clearTimers = () => {
      while (timers.length) clearInterval(timers.pop());
    };
    const retry = () => {
      if (stopped) return;
      setStatus("connecting");
      const wait = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt);
      attempt += 1;
      retryTimer = setTimeout(connect, wait);
    };

    function connect() {
      const token = getAdminToken();
      if (stopped || !token || !WS_BASE) {
        setStatus("off");
        return;
      }
      setStatus("connecting");
      let sentToken = token;
      sentTokenRef = token;
      let errorCode = "";
      const ws = new WebSocket(`${WS_BASE}/api/v1${path}`);
      socket = ws;
      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "auth", token }));
      };
      ws.onmessage = (event) => {
        let frame: LiveFrame;
        try {
          frame = JSON.parse(String(event.data));
        } catch {
          return;
        }
        if (!frame || typeof frame.type !== "string") return;
        if (frame.type === "error") {
          errorCode = String(frame.code ?? "");
          return;
        }
        if (frame.type === "pong" || frame.type === "reauthenticated") return;
        if (frame.type === "snapshot") {
          attempt = 0;
          renewed = false;
          revokedClosed = false;
          setStatus("live");
          opened += 1;
          if (opened > 1) handlers.current.onReconnect?.();
          timers.push(
            setInterval(() => {
              if (ws.readyState === WebSocket.OPEN)
                ws.send(JSON.stringify({ type: "ping" }));
            }, PING_MS),
            // Fallback check in case token rotated in another tab.
            setInterval(() => {
              const current = getAdminToken();
              if (
                current &&
                current !== sentToken &&
                ws.readyState === WebSocket.OPEN
              ) {
                sentToken = current;
                sentTokenRef = current;
                ws.send(JSON.stringify({ type: "auth", token: current }));
              }
            }, TOKEN_CHECK_MS),
          );
        }
        handlers.current.onFrame(frame);
      };
      ws.onclose = (event) => {
        clearTimers();
        if (stopped) return;
        if (event.code !== 4401) return retry();
        // Server closes with 4401 + SESSION_REVOKED when role perms changed; REST refresh can issue a fresh token.
        if (errorCode === "SESSION_REVOKED") {
          revokedClosed = true;
          setStatus("off");
          return;
        }
        if (renewed) {
          setStatus("off");
          return;
        }
        renewed = true;
        refreshAdminToken(sentToken)
          .then((fresh) => {
            if (fresh && fresh !== sentToken) retry();
            else setStatus("off");
          })
          .catch(() => setStatus("off"));
      };
    }

    const onTokenRefreshed = () => {
      if (stopped) return;
      const fresh = getAdminToken();
      if (!fresh) return;
      if (socket && socket.readyState === WebSocket.OPEN) {
        if (fresh !== sentTokenRef) {
          sentTokenRef = fresh;
          socket.send(JSON.stringify({ type: "auth", token: fresh }));
        }
        return;
      }
      if (revokedClosed) {
        revokedClosed = false;
        renewed = false;
        attempt = 0;
        clearTimeout(retryTimer);
        connect();
      }
    };

    window.addEventListener("ryno:admin_token_refreshed", onTokenRefreshed);
    connect();
    return () => {
      stopped = true;
      window.removeEventListener(
        "ryno:admin_token_refreshed",
        onTokenRefreshed,
      );
      clearTimers();
      clearTimeout(retryTimer);
      socket?.close(1000);
      setStatus("off");
    };
  }, [path, enabled]);

  return status;
}
