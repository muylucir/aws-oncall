import useSWR from "swr";
import type { ComputedScheduleEntry } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useSchedules(params?: {
  startDate?: string;
  endDate?: string;
  teamName?: string;
}) {
  const searchParams = new URLSearchParams();
  if (params?.startDate) searchParams.set("startDate", params.startDate);
  if (params?.endDate) searchParams.set("endDate", params.endDate);
  if (params?.teamName) searchParams.set("teamName", params.teamName);
  const query = searchParams.toString();
  const url = `/api/schedules${query ? `?${query}` : ""}`;

  const { data, error, isLoading, mutate } = useSWR<ComputedScheduleEntry[]>(
    url,
    fetcher
  );

  const createOverride = async (override: {
    teamName: string;
    date: string;
    engineerId: string;
    reason?: string;
  }) => {
    const res = await fetch("/api/schedules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(override),
    });
    if (!res.ok) throw new Error("오버라이드 생성에 실패했습니다");
    await mutate();
    return res.json();
  };

  const deleteOverride = async (overrideId: string) => {
    const res = await fetch(
      `/api/schedules/${encodeURIComponent(overrideId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) throw new Error("오버라이드 삭제에 실패했습니다");
    await mutate();
  };

  return {
    entries: data ?? [],
    isLoading,
    isError: error,
    mutate,
    createOverride,
    deleteOverride,
  };
}
