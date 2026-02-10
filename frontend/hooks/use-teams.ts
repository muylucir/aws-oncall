import useSWR from "swr";
import type { Team } from "@/lib/types";

const fetcher = (url: string) => fetch(url).then((res) => res.json());

export function useTeams() {
  const { data, error, isLoading, mutate } = useSWR<Team[]>(
    "/api/teams",
    fetcher
  );

  const createTeam = async (team: { name: string; description: string }) => {
    const res = await fetch("/api/teams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(team),
    });
    if (!res.ok) throw new Error("팀 생성에 실패했습니다");
    await mutate();
    return res.json();
  };

  const updateTeam = async (
    teamId: string,
    team: { name: string; description: string }
  ) => {
    const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(team),
    });
    if (!res.ok) throw new Error("팀 수정에 실패했습니다");
    await mutate();
    return res.json();
  };

  const deleteTeam = async (teamId: string) => {
    const res = await fetch(`/api/teams/${encodeURIComponent(teamId)}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("팀 삭제에 실패했습니다");
    await mutate();
  };

  return {
    teams: data ?? [],
    isLoading,
    isError: error,
    mutate,
    createTeam,
    updateTeam,
    deleteTeam,
  };
}
