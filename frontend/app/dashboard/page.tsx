"use client";

import Link from "next/link";
import { Users, UserCog, Bell, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useTeams } from "@/hooks/use-teams";
import { useCallLogs } from "@/hooks/use-call-logs";
import { useSchedules } from "@/hooks/use-schedules";
import { format } from "date-fns";
import { ko } from "date-fns/locale";

function statusBadge(status: string) {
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

export default function DashboardPage() {
  const { teams, isLoading: teamsLoading } = useTeams();
  const { logs, isLoading: logsLoading } = useCallLogs({ limit: 5, includeTest: true });
  const { entries, isLoading: schedulesLoading } = useSchedules();

  const activeTeams = teams.length;
  const today = new Date().toISOString().split("T")[0];
  const activeSchedules = new Set(entries.filter((e) => e.date === today).map((e) => e.teamName)).size;
  const todayAlerts = logs.length;
  const unresolvedAlerts = logs.filter(
    (l) => l.status === "unresolved" || l.status === "failed"
  ).length;

  const isLoading = teamsLoading || logsLoading || schedulesLoading;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">활성 팀</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? "-" : activeTeams}
            </div>
            <p className="text-xs text-muted-foreground">등록된 팀 수</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">현재 온콜</CardTitle>
            <UserCog className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? "-" : activeSchedules}
            </div>
            <p className="text-xs text-muted-foreground">활성 스케줄</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">최근 알람</CardTitle>
            <Bell className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? "-" : todayAlerts}
            </div>
            <p className="text-xs text-muted-foreground">최근 알람 건수</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">미해결 알람</CardTitle>
            <AlertTriangle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {isLoading ? "-" : unresolvedAlerts}
            </div>
            <p className="text-xs text-muted-foreground">
              조치가 필요한 알람
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>최근 알람</CardTitle>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                로딩 중...
              </p>
            ) : logs.length === 0 ? (
              <p className="text-sm text-muted-foreground py-8 text-center">
                최근 알람이 없습니다
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>시간</TableHead>
                    <TableHead>제목</TableHead>
                    <TableHead>팀</TableHead>
                    <TableHead>상태</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.slice(0, 5).map((log) => (
                    <TableRow key={log.id}>
                      <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {format(new Date(log.createdAt), "MM/dd HH:mm", {
                          locale: ko,
                        })}
                      </TableCell>
                      <TableCell className="font-medium max-w-[200px] truncate">
                        {log.alertTitle}
                      </TableCell>
                      <TableCell>{log.teamName}</TableCell>
                      <TableCell>{statusBadge(log.status)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>빠른 액션</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button asChild className="w-full justify-start" variant="outline">
              <Link href="/dashboard/schedules">스케줄 관리</Link>
            </Button>
            <Button asChild className="w-full justify-start" variant="outline">
              <Link href="/dashboard/leaves">휴가 관리</Link>
            </Button>
            <Button asChild className="w-full justify-start" variant="outline">
              <Link href="/dashboard/test-call">테스트 콜 발신</Link>
            </Button>
            <Button asChild className="w-full justify-start" variant="outline">
              <Link href="/dashboard/call-logs">콜 로그 조회</Link>
            </Button>
            <Button asChild className="w-full justify-start" variant="outline">
              <Link href="/dashboard/teams">팀 관리</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
