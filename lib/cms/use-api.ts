"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/cms/api";

/** `refetchMs` re-reads the paths on an interval while the screen is open (live boards). */
export function useApi<T>(paths: string[], enabled = true, refetchMs?: number) {
  const result = useQuery({
    enabled: enabled && paths.length > 0,
    queryKey: ["cms", paths],
    queryFn: ({ signal }) =>
      Promise.all(paths.map((path) => api(path, { signal }))) as Promise<T>,
    retry: false,
    refetchInterval: refetchMs ?? false,
    refetchOnWindowFocus: false,
    gcTime: 5 * 60_000,
  });
  return {
    data: result.data ?? null,
    error: result.error instanceof Error ? result.error.message : null,
    loading: result.isLoading,
    updatedAt: result.dataUpdatedAt,
  };
}
