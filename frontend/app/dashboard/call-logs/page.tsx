"use client";

import { useState, useCallback } from "react";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { format } from "date-fns";
import { ko } from "date-fns/locale";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCallLogs } from "@/hooks/use-call-logs";
import { useTeams } from "@/hooks/use-teams";
import { CallLogDetailDialog } from "@/components/call-logs/call-log-detail-dialog";
import type { AlertLog } from "@/lib/types";

function statusBadge(status: AlertLog["status"]) {
  switch (status) {
    case "acknowledged":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">확인됨</Badge>;
    case "in-progress":
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">진행중</Badge>;
    case "escalated":
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">에스컬레이션</Badge>;
    case "unresolved":
      return <Badge variant="destructive">미해결</Badge>;
    case "failed":
      return <Badge variant="destructive">실패</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
}

const ALL_VALUE = "__all__";

export default function CallLogsPage() {
  const { teams } = useTeams();
  const [teamFilter, setTeamFilter] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [startDate, setStartDate] = useState<string>("");
  const [endDate, setEndDate] = useState<string>("");
  const [includeTest, setIncludeTest] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [selectedLog, setSelectedLog] = useState<AlertLog | null>(null);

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

  const columns: ColumnDef<AlertLog>[] = [
    {
      accessorKey: "createdAt",
      header: "시간",
      cell: ({ row }) => (
        <span className="whitespace-nowrap text-sm text-muted-foreground">
          {format(new Date(row.original.createdAt), "MM/dd HH:mm", {
            locale: ko,
          })}
        </span>
      ),
    },
    {
      accessorKey: "alertTitle",
      header: "알람 제목",
      cell: ({ row }) => (
        <span className="font-medium max-w-[250px] truncate block">
          {row.original.alertTitle}
        </span>
      ),
    },
    { accessorKey: "teamName", header: "팀" },
    {
      accessorKey: "status",
      header: "상태",
      cell: ({ row }) => statusBadge(row.original.status),
    },
    {
      accessorKey: "totalAttempts",
      header: "시도",
      cell: ({ row }) => (
        <span>
          {row.original.totalAttempts}/{row.original.maxRetries}
        </span>
      ),
    },
    {
      accessorKey: "isTest",
      header: "테스트",
      cell: ({ row }) =>
        row.original.isTest ? (
          <Badge variant="outline" className="text-xs">
            테스트
          </Badge>
        ) : null,
    },
  ];

  const table = useReactTable({
    data: logs,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <div className="space-y-4">
      <h2 className="text-xl font-semibold">콜 로그</h2>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-end">
        <div className="space-y-1">
          <Label className="text-xs">팀</Label>
          <Select
            value={teamFilter || ALL_VALUE}
            onValueChange={(v) => { setTeamFilter(v === ALL_VALUE ? "" : v); setCursor(undefined); }}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="전체" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>전체</SelectItem>
              {teams.map((t) => (
                <SelectItem key={t.id} value={t.name}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">상태</Label>
          <Select
            value={statusFilter || ALL_VALUE}
            onValueChange={(v) => { setStatusFilter(v === ALL_VALUE ? "" : v); setCursor(undefined); }}
          >
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="전체" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_VALUE}>전체</SelectItem>
              <SelectItem value="acknowledged">확인됨</SelectItem>
              <SelectItem value="in-progress">진행중</SelectItem>
              <SelectItem value="escalated">에스컬레이션</SelectItem>
              <SelectItem value="unresolved">미해결</SelectItem>
              <SelectItem value="failed">실패</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">시작일</Label>
          <Input
            type="date"
            className="w-[150px]"
            value={startDate}
            onChange={(e) => { setStartDate(e.target.value); setCursor(undefined); }}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs">종료일</Label>
          <Input
            type="date"
            className="w-[150px]"
            value={endDate}
            onChange={(e) => { setEndDate(e.target.value); setCursor(undefined); }}
          />
        </div>
        <div className="flex items-center gap-2 pb-0.5">
          <Switch
            checked={includeTest}
            onCheckedChange={(v) => { setIncludeTest(v); setCursor(undefined); }}
          />
          <Label className="text-xs">테스트 포함</Label>
        </div>
      </div>

      {isLoading ? (
        <p className="text-center py-8 text-muted-foreground">로딩 중...</p>
      ) : logs.length === 0 ? (
        <p className="text-center py-8 text-muted-foreground">
          조건에 맞는 로그가 없습니다
        </p>
      ) : (
        <>
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                {table.getHeaderGroups().map((hg) => (
                  <TableRow key={hg.id}>
                    {hg.headers.map((header) => (
                      <TableHead key={header.id}>
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </TableHead>
                    ))}
                  </TableRow>
                ))}
              </TableHeader>
              <TableBody>
                {table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => setSelectedLog(row.original)}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id}>
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {nextCursor && (
            <div className="text-center">
              <Button variant="outline" onClick={handleLoadMore}>
                더 보기
              </Button>
            </div>
          )}
        </>
      )}

      <CallLogDetailDialog
        log={selectedLog}
        open={!!selectedLog}
        onOpenChange={(open) => !open && setSelectedLog(null)}
      />
    </div>
  );
}
