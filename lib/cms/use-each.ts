"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { api } from "@/lib/cms/api";

/**
 * Reads several records at once (one call per path). One that fails is skipped instead of
 * failing the rest, and the last answer stays on screen while the next one loads.
 */
export function useEach<T>(paths: string[], refetchMs?: number) {
  return useQuery({
    queryKey: ["cms", "each", paths],
    enabled: paths.length > 0,
    queryFn: async ({ signal }) => {
      const all = await Promise.allSettled(
        paths.map((p) => api(p, { signal }) as Promise<T>),
      );
      return all.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
    },
    placeholderData: keepPreviousData,
    retry: false,
    refetchInterval: refetchMs ?? false,
    refetchOnWindowFocus: false,
  }).data;
}
