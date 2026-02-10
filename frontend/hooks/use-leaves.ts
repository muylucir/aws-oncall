import useSWR from "swr";
import type { Leave } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useLeaves(engineerId?: string) {
  const url = engineerId
    ? `/api/leaves?engineerId=${encodeURIComponent(engineerId)}`
    : "/api/leaves";

  const { data, error, isLoading, mutate } = useSWR<Leave[]>(url, fetcher);

  const createLeave = async (leave: {
    engineerId: string;
    engineerName?: string;
    startDate: string;
    endDate: string;
    reason?: string;
  }) => {
    const res = await fetch("/api/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(leave),
    });
    if (!res.ok) throw new Error("휴가 등록에 실패했습니다");
    await mutate();
    return res.json();
  };

  const deleteLeave = async (leaveId: string) => {
    const res = await fetch(
      `/api/leaves/${encodeURIComponent(leaveId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) throw new Error("휴가 삭제에 실패했습니다");
    await mutate();
  };

  return {
    leaves: data ?? [],
    isLoading,
    isError: error,
    mutate,
    createLeave,
    deleteLeave,
  };
}
