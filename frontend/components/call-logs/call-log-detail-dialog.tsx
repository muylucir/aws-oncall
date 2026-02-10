"use client";

import { format } from "date-fns";
import { ko } from "date-fns/locale";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { AlertLog, CallAttempt } from "@/lib/types";

function attemptStatusBadge(status: CallAttempt["status"]) {
  switch (status) {
    case "acknowledged":
      return <Badge className="bg-green-100 text-green-800 hover:bg-green-100">확인</Badge>;
    case "connected":
      return <Badge className="bg-blue-100 text-blue-800 hover:bg-blue-100">연결됨</Badge>;
    case "initiated":
      return <Badge className="bg-sky-100 text-sky-800 hover:bg-sky-100">발신중</Badge>;
    case "no-answer":
      return <Badge variant="secondary">무응답</Badge>;
    case "failed":
      return <Badge variant="destructive">실패</Badge>;
    case "busy":
      return <Badge className="bg-yellow-100 text-yellow-800 hover:bg-yellow-100">통화중</Badge>;
    default:
      return <Badge variant="secondary">{status}</Badge>;
  }
}

export function CallLogDetailDialog({
  log,
  open,
  onOpenChange,
}: {
  log: AlertLog | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (!log) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-base">{log.alertTitle}</DialogTitle>
        </DialogHeader>

        <div className="space-y-1 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">모니터 ID</span>
            <span className="font-mono">{log.monitorId}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">생성 시각</span>
            <span>
              {format(new Date(log.createdAt), "yyyy-MM-dd HH:mm:ss", {
                locale: ko,
              })}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">팀</span>
            <span>{log.teamName}</span>
          </div>
        </div>

        <Separator />

        <div>
          <h4 className="text-sm font-semibold mb-3">콜 시도 이력</h4>
          <div className="relative pl-6">
            <div className="absolute left-2 top-1 bottom-1 w-px bg-border" />
            <div className="space-y-4">
              {log.callAttempts.map((attempt, i) => (
                <div key={i} className="relative">
                  <div className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />
                  <div className="rounded-md border p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">
                        #{attempt.attempt} {attempt.engineerName}
                      </span>
                      {attemptStatusBadge(attempt.status)}
                    </div>
                    <div className="text-xs text-muted-foreground space-y-0.5">
                      <div>전화번호: {attempt.phoneNumber}</div>
                      <div>
                        시각:{" "}
                        {format(
                          new Date(attempt.calledAt),
                          "HH:mm:ss",
                          { locale: ko }
                        )}
                      </div>
                      {attempt.duration > 0 && (
                        <div>통화시간: {attempt.duration}초</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <Separator />

        <div>
          <h4 className="text-sm font-semibold mb-2">원본 페이로드</h4>
          <ScrollArea className="h-[200px] rounded-md border">
            <pre className="p-3 text-xs font-mono whitespace-pre-wrap">
              {JSON.stringify(log.alertPayload, null, 2)}
            </pre>
          </ScrollArea>
        </div>
      </DialogContent>
    </Dialog>
  );
}
