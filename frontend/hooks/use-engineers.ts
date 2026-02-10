import useSWR, { mutate as globalMutate } from "swr";
import type { Engineer } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useEngineers() {
  const { data, error, isLoading, mutate } = useSWR<Engineer[]>(
    "/api/engineers",
    fetcher
  );

  const createEngineer = async (engineer: {
    name: string;
    phoneNumber: string;
    email: string;
    teams?: string[];
  }) => {
    const res = await fetch("/api/engineers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(engineer),
    });
    if (!res.ok) throw new Error("엔지니어 등록에 실패했습니다");
    await mutate();
    await globalMutate("/api/teams");
    return res.json();
  };

  const updateEngineer = async (
    engineerId: string,
    engineer: {
      name: string;
      phoneNumber: string;
      email: string;
      teams?: string[];
      active?: boolean;
    }
  ) => {
    const res = await fetch(
      `/api/engineers/${encodeURIComponent(engineerId)}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(engineer),
      }
    );
    if (!res.ok) throw new Error("엔지니어 수정에 실패했습니다");
    await mutate();
    await globalMutate("/api/teams");
    return res.json();
  };

  const deleteEngineer = async (engineerId: string) => {
    const res = await fetch(
      `/api/engineers/${encodeURIComponent(engineerId)}`,
      { method: "DELETE" }
    );
    if (!res.ok) throw new Error("엔지니어 삭제에 실패했습니다");
    await mutate();
    await globalMutate("/api/teams");
  };

  return {
    engineers: data ?? [],
    isLoading,
    isError: error,
    mutate,
    createEngineer,
    updateEngineer,
    deleteEngineer,
  };
}
