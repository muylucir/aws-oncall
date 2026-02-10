import useSWR from "swr";
import type { SystemSettings } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useSettings() {
  const { data, error, isLoading, mutate } = useSWR<SystemSettings>(
    "/api/settings",
    fetcher
  );

  const updateSettings = async (settings: Partial<SystemSettings>) => {
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    if (!res.ok) throw new Error("설정 저장에 실패했습니다");
    await mutate();
    return res.json();
  };

  return {
    settings: data,
    isLoading,
    isError: error,
    mutate,
    updateSettings,
  };
}
