import useSWR from "swr";
import type { AlertLog, PaginatedResponse } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

interface UseCallLogsParams {
  teamName?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  cursor?: string;
  limit?: number;
  includeTest?: boolean;
}

export function useCallLogs(params: UseCallLogsParams = {}) {
  const searchParams = new URLSearchParams();
  if (params.teamName) searchParams.set("teamName", params.teamName);
  if (params.status) searchParams.set("status", params.status);
  if (params.startDate) searchParams.set("startDate", params.startDate);
  if (params.endDate) searchParams.set("endDate", params.endDate);
  if (params.cursor) searchParams.set("cursor", params.cursor);
  if (params.limit) searchParams.set("limit", String(params.limit));
  if (params.includeTest) searchParams.set("includeTest", "true");

  const query = searchParams.toString();
  const url = `/api/call-logs${query ? `?${query}` : ""}`;

  const { data, error, isLoading, mutate } = useSWR<PaginatedResponse<AlertLog>>(
    url,
    fetcher
  );

  return {
    logs: data?.data ?? [],
    nextCursor: data?.nextCursor,
    totalCount: data?.totalCount,
    isLoading,
    isError: error,
    mutate,
  };
}
