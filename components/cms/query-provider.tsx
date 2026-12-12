"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { ADMIN_LOGOUT_SYNC_KEY, dropInMemorySession } from "@/lib/cms/auth";

export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  useEffect(() => {
    const clear = () => client.clear();
    const onTokenRefreshed = () => {
      // Reload `/admin/workspace` immediately when access token rotates (e.g. after role-perm edit).
      void client.invalidateQueries({
        queryKey: ["cms", ["/admin/workspace"]],
      });
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === ADMIN_LOGOUT_SYNC_KEY && event.newValue) {
        dropInMemorySession();
        client.clear();
        window.dispatchEvent(new CustomEvent("ryno:admin_unauthorized"));
      }
    };
    window.addEventListener("ryno:admin_session_cleared", clear);
    window.addEventListener("ryno:admin_token_refreshed", onTokenRefreshed);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("ryno:admin_session_cleared", clear);
      window.removeEventListener(
        "ryno:admin_token_refreshed",
        onTokenRefreshed,
      );
      window.removeEventListener("storage", onStorage);
    };
  }, [client]);
  return (
    <QueryClientProvider client={client}>
      <MotionConfig
        reducedMotion="user"
        transition={{ duration: 0.18, ease: "easeOut" }}
      >
        {children}
      </MotionConfig>
    </QueryClientProvider>
  );
}
