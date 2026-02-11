"use client";

import { useState, useCallback } from "react";
import { format } from "date-fns";
import { ko } from "date-fns/locale";

import Table from "@cloudscape-design/components/table";
import Header from "@cloudscape-design/components/header";
import Button from "@cloudscape-design/components/button";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import DatePicker from "@cloudscape-design/components/date-picker";
import Toggle from "@cloudscape-design/components/toggle";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Box from "@cloudscape-design/components/box";
import StatusIndicator from "@cloudscape-design/components/status-indicator";
import Badge from "@cloudscape-design/components/badge";
import FormField from "@cloudscape-design/components/form-field";

import { useCallLogs } from "@/hooks/use-call-logs";
import { useTeams } from "@/hooks/use-teams";
import { CallLogDetailDialog } from "@/components/call-logs/call-log-detail-dialog";
import type { AlertLog } from "@/lib/types";

/** Convert "YYYY-MM-DD" (data model) to "YYYY/MM/DD" (Cloudscape DatePicker) */
function toCloudscapeDate(isoDate: string): string {
  return isoDate.replace(/-/g, "/");
}

/** Convert "YYYY/MM/DD" (Cloudscape DatePicker) to "YYYY-MM-DD" (data model) */
function fromCloudscapeDate(csDate: string): string {
  return csDate.replace(/\//g, "-");
}

function statusIndicator(status: AlertLog["status"]) {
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

const ALL_OPTION: SelectProps.Option = { value: "", label: "전체" };

export default function CallLogsPage() {
  const { teams } = useTeams();
  const [teamFilter, setTeamFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [includeTest, setIncludeTest] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [selectedItems, setSelectedItems] = useState<AlertLog[]>([]);

  const { logs, nextCursor, isLoading } = useCallLogs({
    teamName: teamFilter || undefined,
    status: statusFilter || undefined,
    startDate: startDate || undefined,
    endDate: endDate || undefined,
    cursor,
    includeTest,
  });

  const handleLoadMore = useCallback(() => {
    if (nextCursor) setCursor(nextCursor);
  }, [nextCursor]);

  const selectedLog = selectedItems.length > 0 ? selectedItems[0] : null;

  const teamOptions: SelectProps.Option[] = [
    ALL_OPTION,
    ...teams.map((t) => ({ value: t.name, label: t.name })),
  ];

  const statusOptions: SelectProps.Option[] = [
    ALL_OPTION,
    { value: "acknowledged", label: "확인됨" },
    { value: "in-progress", label: "진행중" },
    { value: "escalated", label: "에스컬레이션" },
    { value: "unresolved", label: "미해결" },
    { value: "failed", label: "실패" },
  ];

  return (
    <SpaceBetween size="l">
      <Header>콜 로그</Header>

      {/* Filters */}
      <SpaceBetween direction="horizontal" size="m">
        <FormField label="팀">
          <Select
            selectedOption={
              teamOptions.find((o) => o.value === teamFilter) ?? ALL_OPTION
            }
            onChange={({ detail }) => {
              setTeamFilter(detail.selectedOption.value ?? "");
              setCursor(undefined);
            }}
            options={teamOptions}
          />
        </FormField>
        <FormField label="상태">
          <Select
            selectedOption={
              statusOptions.find((o) => o.value === statusFilter) ?? ALL_OPTION
            }
            onChange={({ detail }) => {
              setStatusFilter(detail.selectedOption.value ?? "");
              setCursor(undefined);
            }}
            options={statusOptions}
          />
        </FormField>
        <FormField label="시작일">
          <DatePicker
            value={startDate ? toCloudscapeDate(startDate) : ""}
            onChange={({ detail }) => {
              setStartDate(detail.value ? fromCloudscapeDate(detail.value) : "");
              setCursor(undefined);
            }}
            placeholder="YYYY/MM/DD"
          />
        </FormField>
        <FormField label="종료일">
          <DatePicker
            value={endDate ? toCloudscapeDate(endDate) : ""}
            onChange={({ detail }) => {
              setEndDate(detail.value ? fromCloudscapeDate(detail.value) : "");
              setCursor(undefined);
            }}
            placeholder="YYYY/MM/DD"
          />
        </FormField>
        <FormField label="&nbsp;">
          <Toggle
            checked={includeTest}
            onChange={({ detail }) => {
              setIncludeTest(detail.checked);
              setCursor(undefined);
            }}
          >
            테스트 포함
          </Toggle>
        </FormField>
      </SpaceBetween>

      <Table
        selectionType="single"
        selectedItems={selectedItems}
        onSelectionChange={({ detail }) =>
          setSelectedItems(detail.selectedItems)
        }
        columnDefinitions={[
          {
            id: "createdAt",
            header: "시간",
            cell: (item: AlertLog) =>
              format(new Date(item.createdAt), "MM/dd HH:mm", { locale: ko }),
            sortingField: "createdAt",
          },
          {
            id: "alertTitle",
            header: "알람 제목",
            cell: (item: AlertLog) => (
              <Box fontWeight="bold">
                <span
                  style={{
                    maxWidth: 250,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    display: "inline-block",
                  }}
                >
                  {item.alertTitle}
                </span>
              </Box>
            ),
          },
          {
            id: "alertSource",
            header: "알림 소스",
            cell: (item: AlertLog) => (
              <Badge color="blue">{item.alertSource ?? 'datadog'}</Badge>
            ),
          },
          {
            id: "teamName",
            header: "팀",
            cell: (item: AlertLog) => item.teamName,
          },
          {
            id: "status",
            header: "상태",
            cell: (item: AlertLog) => statusIndicator(item.status),
          },
          {
            id: "totalAttempts",
            header: "시도",
            cell: (item: AlertLog) =>
              `${item.totalAttempts}/${item.maxRetries}`,
          },
          {
            id: "isTest",
            header: "테스트",
            cell: (item: AlertLog) =>
              item.isTest ? <Badge color="grey">테스트</Badge> : null,
          },
        ]}
        items={logs}
        loading={isLoading}
        loadingText="로딩 중..."
        empty={
          <Box textAlign="center" color="inherit" padding="l">
            <b>조건에 맞는 로그가 없습니다</b>
          </Box>
        }
      />

      {nextCursor && (
        <Box textAlign="center">
          <Button variant="normal" onClick={handleLoadMore}>
            더 보기
          </Button>
        </Box>
      )}

      <CallLogDetailDialog
        log={selectedLog}
        open={!!selectedLog}
        onOpenChange={(open) => {
          if (!open) setSelectedItems([]);
        }}
      />
    </SpaceBetween>
  );
}
