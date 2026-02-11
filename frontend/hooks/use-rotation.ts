import useSWR from "swr";
import type { RotationConfig } from "@/lib/types";

const fetcher = (url: string) =>
  fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Failed to fetch: ${res.status}`);
    return res.json();
  });

export function useRotation(teamId: string) {
  const { data, error, isLoading, mutate } = useSWR<RotationConfig>(
    teamId ? `/api/teams/${encodeURIComponent(teamId)}/rotation` : null,
    fetcher
  );

  const updateRotation = async (config: {
    rotationOrder: string[];
    handoffDay: number;
    rotationStartDate: string;
  }) => {
    const res = await fetch(
      `/api/teams/${encodeURIComponent(teamId)}/rotation`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      }
    );
    if (!res.ok) throw new Error("로테이션 설정에 실패했습니다");
    await mutate();
    return res.json();
  };

  return {
    rotation: data ?? null,
    isLoading,
    isError: error,
    mutate,
    updateRotation,
  };
}
