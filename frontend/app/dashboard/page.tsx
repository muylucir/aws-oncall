"use client";

import { useState, useEffect } from "react";
import Box from "@cloudscape-design/components/box";
import ColumnLayout from "@cloudscape-design/components/column-layout";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Table from "@cloudscape-design/components/table";

import { useTeams } from "@/hooks/use-teams";
import { useCallLogs } from "@/hooks/use-call-logs";
import { useSchedules } from "@/hooks/use-schedules";
import { format } from "date-fns";
import { ko } from "date-fns/locale";
import type { AlertLog } from "@/lib/types";

function statusIndicator(status: string) {
  switch (status) {
    case "acknowledged":
      return <StatusIndicator type="success">확인됨</StatusIndicator>;
    case "in-progress":
      return <StatusIndicator type="in-progress">진행중</StatusIndicator>;
    case "escalated":
      return <StatusIndicator type="warning">에스컬레이션</StatusIndicator>;
    case "unresolved":
      return <StatusIndicator type="error">미해결</StatusIndicator>;
    case "failed":
      return <StatusIndicator type="error">실패</StatusIndicator>;
    default:
      return <StatusIndicator type="info">{status}</StatusIndicator>;
  }
}

export default function DashboardPage() {
  const { teams, isLoading: teamsLoading } = useTeams();
  const { logs, isLoading: logsLoading } = useCallLogs({ limit: 5, includeTest: true });
  const { entries, isLoading: schedulesLoading } = useSchedules();

  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(new Date().toISOString().split("T")[0]);
  }, []);

  const activeTeams = teams.length;
  const activeSchedules = today
    ? new Set(entries.filter((e) => e.date === today).map((e) => e.teamName)).size
    : 0;
  const todayAlerts = logs.length;
  const unresolvedAlerts = logs.filter(
    (l) => l.status === "unresolved" || l.status === "failed"
  ).length;

  const isLoading = teamsLoading || logsLoading || schedulesLoading;

  return (
    <SpaceBetween size="l">
      <ColumnLayout columns={4} variant="text-grid">
        <Container>
          <SpaceBetween size="xxs">
            <Box variant="awsui-key-label">활성 팀</Box>
            <Box variant="h1">{isLoading ? "-" : activeTeams}</Box>
            <Box variant="small" color="text-body-secondary">등록된 팀 수</Box>
          </SpaceBetween>
        </Container>
        <Container>
          <SpaceBetween size="xxs">
            <Box variant="awsui-key-label">현재 온콜</Box>
            <Box variant="h1">{isLoading ? "-" : activeSchedules}</Box>
            <Box variant="small" color="text-body-secondary">활성 스케줄</Box>
          </SpaceBetween>
        </Container>
        <Container>
          <SpaceBetween size="xxs">
            <Box variant="awsui-key-label">최근 알람</Box>
            <Box variant="h1">{isLoading ? "-" : todayAlerts}</Box>
            <Box variant="small" color="text-body-secondary">최근 알람 건수</Box>
          </SpaceBetween>
        </Container>
        <Container>
          <SpaceBetween size="xxs">
            <Box variant="awsui-key-label">미해결 알람</Box>
            <Box variant="h1">{isLoading ? "-" : unresolvedAlerts}</Box>
            <Box variant="small" color="text-body-secondary">조치가 필요한 알람</Box>
          </SpaceBetween>
        </Container>
      </ColumnLayout>

      <Table<AlertLog>
        header={<Header>최근 알람</Header>}
        loading={isLoading}
        loadingText="로딩 중..."
        items={logs.slice(0, 5)}
        empty={
          <Box textAlign="center" color="inherit" padding="l">
            최근 알람이 없습니다
          </Box>
        }
        columnDefinitions={[
          {
            id: "time",
            header: "시간",
            cell: (item) =>
              format(new Date(item.createdAt), "MM/dd HH:mm", { locale: ko }),
            width: 120,
          },
          {
            id: "title",
            header: "제목",
            cell: (item) => item.alertTitle,
          },
          {
            id: "team",
            header: "팀",
            cell: (item) => item.teamName,
            width: 120,
          },
          {
            id: "status",
            header: "상태",
            cell: (item) => statusIndicator(item.status),
            width: 140,
          },
        ]}
      />
    </SpaceBetween>
  );
}
