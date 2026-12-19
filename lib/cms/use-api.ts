"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/cms/api";

export type RefetchIntervalOption<T> =
  number | false | ((data: T | undefined) => number | false | undefined);

/** `refetchMs` re-reads the paths on an interval while the screen is open (live boards). */
export function useApi<T>(
  paths: string[],
  enabled = true,
  refetchMs?: RefetchIntervalOption<T>,
) {
  const result = useQuery({
    enabled: enabled && paths.length > 0,
    queryKey: ["cms", paths],
    queryFn: ({ signal }) =>
      Promise.all(paths.map((path) => api(path, { signal }))) as Promise<T>,
    retry: false,
    refetchInterval:
      typeof refetchMs === "function"
        ? (query) => refetchMs(query.state.data) ?? false
        : (refetchMs ?? false),
    refetchOnWindowFocus: false,
    gcTime: 5 * 60_000,
  });
  return {
    data: result.data ?? null,
    error: result.error instanceof Error ? result.error.message : null,
    loading: result.isLoading,
    fetching: result.isFetching,
    updatedAt: result.dataUpdatedAt,
    refetch: result.refetch,
  };
}
