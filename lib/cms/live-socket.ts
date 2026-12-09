"use client";
import { useEffect, useRef, useState } from "react";
import { getAdminToken, refreshAdminToken } from "@/lib/cms/auth";

/**
 * The Next.js `/api/v1` proxy can't carry WebSockets, so the browser connects to the backend itself.
 * NEXT_PUBLIC_BACKEND_WS_URL is the backend origin as ws:// or wss:// (same server as BACKEND_API_URL).
 */
const WS_BASE = (
  process.env.NEXT_PUBLIC_BACKEND_WS_URL || "wss://54-252-167-25.sslip.io"
).replace(/\/+$/, "");

export type LiveStatus = "connecting" | "live" | "off";
export type LiveFrame = { type: string } & Record<string, unknown>;

const PING_MS = 25_000;
const TOKEN_CHECK_MS = 15_000;
const MAX_BACKOFF_MS = 30_000;

/**
 * One backend socket (API_CONTRACTS §7.1): the token goes in the first message, never the URL; the server
 * answers with a "snapshot", then live events. Reconnects with backoff after drops; after a 4401 it renews
 * the token once and stops if access is still refused (for example an admin without support.manage).
 * `onFrame` gets every frame, the snapshot included; `onReconnect` runs when a later connection opens, so
 * the caller can re-read REST (the source of truth).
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
    if (!enabled || typeof window === "undefined") return;
    let socket: WebSocket | null = null;
    let stopped = false;
    let attempt = 0;
    let opened = 0;
    let renewed = false;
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
      if (stopped || !token) {
        setStatus("off");
        return;
      }
      setStatus("connecting");
      let sentToken = token;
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
          setStatus("live");
          opened += 1;
          if (opened > 1) handlers.current.onReconnect?.();
          timers.push(
            setInterval(() => {
              if (ws.readyState === WebSocket.OPEN)
                ws.send(JSON.stringify({ type: "ping" }));
            }, PING_MS),
            // The REST client renews the token on its own; hand the new one to the open socket.
            setInterval(() => {
              const current = getAdminToken();
              if (
                current &&
                current !== sentToken &&
                ws.readyState === WebSocket.OPEN
              ) {
                sentToken = current;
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
        if (errorCode === "SESSION_REVOKED" || renewed) {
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

    connect();
    return () => {
      stopped = true;
      clearTimers();
      clearTimeout(retryTimer);
      socket?.close(1000);
      setStatus("off");
    };
  }, [path, enabled]);

  return status;
}
