"use client";

import { useState, useMemo, useCallback } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Plus,
  X,
  Trash2,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  addMonths,
  subMonths,
  getDay,
} from "date-fns";
import { ko } from "date-fns/locale";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useSchedules } from "@/hooks/use-schedules";
import { useTeams } from "@/hooks/use-teams";
import { useEngineers } from "@/hooks/use-engineers";
import { useRotation } from "@/hooks/use-rotation";
import { overrideSchema, type OverrideFormValues } from "@/lib/validators";
import type { ComputedScheduleEntry } from "@/lib/types";

// ─── Team color helpers ─────────────────────────────────────────────────────

const TEAM_BG: Record<string, string> = {
  platform: "bg-blue-200 text-blue-900",
  payment: "bg-green-200 text-green-900",
  security: "bg-purple-200 text-purple-900",
};

const TEAM_BG_OVERRIDE: Record<string, string> = {
  platform: "bg-orange-200 text-orange-900",
  payment: "bg-orange-200 text-orange-900",
  security: "bg-orange-200 text-orange-900",
};

function entryBadgeClass(entry: ComputedScheduleEntry): string {
  if (entry.source === "override") {
    return TEAM_BG_OVERRIDE[entry.teamName] ?? "bg-orange-200 text-orange-900";
  }
  return TEAM_BG[entry.teamName] ?? "bg-gray-200 text-gray-900";
}

// ─── Day names for handoff / calendar ───────────────────────────────────────

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

// ─── Rotation config card (one per team) ────────────────────────────────────

function RotationConfigCard({ teamName }: { teamName: string }) {
  const { rotation, isLoading, updateRotation } = useRotation(teamName);
  const { teams } = useTeams();
  const { engineers } = useEngineers();

  const [order, setOrder] = useState<string[]>([]);
  const [handoffDay, setHandoffDay] = useState<number>(1);
  const [startDate, setStartDate] = useState<string>("");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);

  // Sync from rotation data once loaded
  if (rotation && !initialized) {
    setOrder(rotation.rotationOrder);
    setHandoffDay(rotation.handoffDay);
    setStartDate(rotation.rotationStartDate);
    setInitialized(true);
  }

  const team = teams.find((t) => t.name === teamName);
  const teamMembers = team?.members ?? [];

  // Members not yet in the rotation order
  const availableMembers = teamMembers.filter(
    (m) => !order.includes(m.engineerId)
  );

  const moveUp = (index: number) => {
    if (index === 0) return;
    const next = [...order];
    [next[index - 1], next[index]] = [next[index], next[index - 1]];
    setOrder(next);
  };

  const moveDown = (index: number) => {
    if (index === order.length - 1) return;
    const next = [...order];
    [next[index], next[index + 1]] = [next[index + 1], next[index]];
    setOrder(next);
  };

  const remove = (index: number) => {
    setOrder(order.filter((_, i) => i !== index));
  };

  const addMember = (engineerId: string) => {
    if (!order.includes(engineerId)) {
      setOrder([...order, engineerId]);
    }
  };

  const engineerNameById = (id: string): string => {
    const eng = engineers.find((e) => e.id === id);
    return eng?.name ?? id;
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateRotation({
        rotationOrder: order,
        handoffDay,
        rotationStartDate: startDate,
      });
      toast.success(`${teamName} 로테이션 설정이 저장되었습니다`);
    } catch {
      toast.error("로테이션 설정 저장에 실패했습니다");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{teamName}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">로딩 중...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{teamName}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Rotation order list */}
        <div>
          <p className="text-sm font-medium mb-2">로테이션 순서</p>
          {order.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              멤버가 없습니다. 아래에서 추가해주세요.
            </p>
          ) : (
            <div className="space-y-1">
              {order.map((engId, idx) => (
                <div
                  key={engId}
                  className="flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm"
                >
                  <span className="text-muted-foreground w-5 text-center">
                    {idx + 1}
                  </span>
                  <span className="flex-1">{engineerNameById(engId)}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => moveUp(idx)}
                    disabled={idx === 0}
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6"
                    onClick={() => moveDown(idx)}
                    disabled={idx === order.length - 1}
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-destructive hover:text-destructive"
                    onClick={() => remove(idx)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          {availableMembers.length > 0 && (
            <div className="mt-2">
              <Select onValueChange={(v) => addMember(v)}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="멤버 추가" />
                </SelectTrigger>
                <SelectContent>
                  {availableMembers.map((m) => (
                    <SelectItem key={m.engineerId} value={m.engineerId}>
                      {m.engineerName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        {/* Handoff day */}
        <div>
          <p className="text-sm font-medium mb-2">교대 요일</p>
          <Select
            value={String(handoffDay)}
            onValueChange={(v) => setHandoffDay(Number(v))}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAY_NAMES.map((name, idx) => (
                <SelectItem key={idx} value={String(idx)}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Rotation start date */}
        <div>
          <p className="text-sm font-medium mb-2">로테이션 기준 시작일</p>
          <input
            type="date"
            className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>

        {/* Save */}
        <Button
          className="w-full"
          onClick={handleSave}
          disabled={saving || order.length === 0}
        >
          {saving ? "저장 중..." : "저장"}
        </Button>
      </CardContent>
    </Card>
  );
}

// ─── Main page component ────────────────────────────────────────────────────

export default function SchedulesPage() {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const monthStartDate = format(startOfMonth(currentMonth), "yyyy-MM-dd");
  const monthEndDate = format(endOfMonth(currentMonth), "yyyy-MM-dd");

  const { entries, isLoading, createOverride, deleteOverride } = useSchedules({
    startDate: monthStartDate,
    endDate: monthEndDate,
  });
  const { teams } = useTeams();
  const { engineers } = useEngineers();

  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string>("");

  const form = useForm<OverrideFormValues>({
    resolver: zodResolver(overrideSchema),
    defaultValues: { teamName: "", date: "", engineerId: "", reason: "" },
  });

  const openOverrideDialog = useCallback(
    (date?: string) => {
      form.reset({
        teamName: "",
        date: date ?? "",
        engineerId: "",
        reason: "",
      });
      setPrefillDate(date ?? "");
      setOverrideDialogOpen(true);
    },
    [form]
  );

  const onOverrideSubmit = async (values: OverrideFormValues) => {
    try {
      await createOverride({
        teamName: values.teamName,
        date: values.date,
        engineerId: values.engineerId,
        reason: values.reason,
      });
      toast.success("오버라이드가 생성되었습니다");
      setOverrideDialogOpen(false);
      form.reset();
    } catch {
      toast.error("오버라이드 생성에 실패했습니다");
    }
  };

  const handleDeleteOverride = async (entry: ComputedScheduleEntry) => {
    const id = `${entry.teamName}::${entry.date}`;
    try {
      await deleteOverride(id);
      toast.success("오버라이드가 삭제되었습니다");
    } catch {
      toast.error("오버라이드 삭제에 실패했습니다");
    }
  };

  // ── Calendar data ──

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const days = eachDayOfInterval({ start: monthStart, end: monthEnd });
  const startDayOfWeek = getDay(monthStart);

  // Group entries by date
  const entriesByDate = useMemo(() => {
    const map = new Map<string, ComputedScheduleEntry[]>();
    for (const entry of entries) {
      const list = map.get(entry.date) ?? [];
      list.push(entry);
      map.set(entry.date, list);
    }
    return map;
  }, [entries]);

  // Overrides for the override tab
  const overrideEntries = useMemo(
    () => entries.filter((e) => e.source === "override"),
    [entries]
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold">스케줄 관리</h2>
      </div>

      <Tabs defaultValue="calendar">
        <TabsList>
          <TabsTrigger value="calendar">캘린더</TabsTrigger>
          <TabsTrigger value="rotation">로테이션 설정</TabsTrigger>
          <TabsTrigger value="overrides">오버라이드</TabsTrigger>
        </TabsList>

        {/* ── Tab 1: Calendar ── */}
        <TabsContent value="calendar">
          <div className="rounded-md border p-4">
            {/* Month navigation */}
            <div className="flex items-center justify-between mb-4">
              <Button
                variant="outline"
                size="icon"
                onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h3 className="font-semibold">
                {format(currentMonth, "yyyy년 M월", { locale: ko })}
              </h3>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {isLoading ? (
              <p className="text-center py-8 text-muted-foreground">
                로딩 중...
              </p>
            ) : (
              <div className="grid grid-cols-7 gap-px bg-muted rounded-md overflow-hidden">
                {/* Day-of-week headers */}
                {DAY_NAMES.map((d) => (
                  <div
                    key={d}
                    className="bg-background p-2 text-center text-sm font-medium text-muted-foreground"
                  >
                    {d}
                  </div>
                ))}

                {/* Empty cells before month start */}
                {Array.from({ length: startDayOfWeek }).map((_, i) => (
                  <div
                    key={`empty-${i}`}
                    className="bg-background p-2 min-h-[90px]"
                  />
                ))}

                {/* Day cells */}
                {days.map((day) => {
                  const dateStr = format(day, "yyyy-MM-dd");
                  const dayEntries = entriesByDate.get(dateStr) ?? [];

                  return (
                    <div
                      key={dateStr}
                      className="bg-background p-1.5 min-h-[90px] cursor-pointer hover:bg-muted/40 transition-colors"
                      onClick={() => openOverrideDialog(dateStr)}
                    >
                      <span className="text-xs font-medium">
                        {format(day, "d")}
                      </span>
                      <div className="mt-1 space-y-0.5">
                        {dayEntries.map((entry) => (
                          <div
                            key={`${entry.teamName}-${entry.date}`}
                            className={`text-[10px] px-1 py-0.5 rounded truncate flex items-center gap-0.5 ${entryBadgeClass(entry)}`}
                            title={`${entry.teamName}: ${entry.engineerName}${entry.source === "override" ? " (오버라이드)" : ""}${entry.source === "skip" ? " (대체)" : ""}`}
                          >
                            {entry.source === "skip" && (
                              <span className="font-bold">*</span>
                            )}
                            <span className="truncate">
                              {entry.engineerName}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Legend */}
            <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground">
              <div className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-blue-200" />
                platform
              </div>
              <div className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-green-200" />
                payment
              </div>
              <div className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-purple-200" />
                security
              </div>
              <div className="flex items-center gap-1">
                <span className="inline-block w-3 h-3 rounded bg-orange-200" />
                오버라이드
              </div>
              <div className="flex items-center gap-1">
                <span className="font-bold">*</span>
                대체 (휴가)
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ── Tab 2: Rotation config ── */}
        <TabsContent value="rotation">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {teams.map((team) => (
              <RotationConfigCard key={team.id} teamName={team.name} />
            ))}
            {teams.length === 0 && (
              <p className="text-sm text-muted-foreground col-span-full text-center py-8">
                등록된 팀이 없습니다
              </p>
            )}
          </div>
        </TabsContent>

        {/* ── Tab 3: Overrides ── */}
        <TabsContent value="overrides">
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button onClick={() => openOverrideDialog()}>
                <Plus className="mr-2 h-4 w-4" />
                오버라이드 추가
              </Button>
            </div>

            {isLoading ? (
              <p className="text-center py-8 text-muted-foreground">
                로딩 중...
              </p>
            ) : overrideEntries.length === 0 ? (
              <p className="text-center py-8 text-muted-foreground">
                이 달에 등록된 오버라이드가 없습니다
              </p>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>팀</TableHead>
                      <TableHead>날짜</TableHead>
                      <TableHead>담당자</TableHead>
                      <TableHead>사유</TableHead>
                      <TableHead className="w-[80px]">액션</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {overrideEntries.map((entry) => (
                      <TableRow key={`${entry.teamName}-${entry.date}`}>
                        <TableCell>
                          <Badge
                            variant="secondary"
                            className={
                              TEAM_BG[entry.teamName] ??
                              "bg-gray-200 text-gray-900"
                            }
                          >
                            {entry.teamName}
                          </Badge>
                        </TableCell>
                        <TableCell>{entry.date}</TableCell>
                        <TableCell>{entry.engineerName}</TableCell>
                        <TableCell className="text-muted-foreground">
                          -
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => handleDeleteOverride(entry)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ── Override dialog (shared between calendar click and override tab) ── */}
      <Dialog open={overrideDialogOpen} onOpenChange={setOverrideDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>오버라이드 추가</DialogTitle>
          </DialogHeader>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onOverrideSubmit)}
              className="space-y-4"
            >
              <FormField
                control={form.control}
                name="teamName"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>팀</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="팀 선택" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {teams.map((t) => (
                          <SelectItem key={t.id} value={t.name}>
                            {t.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>날짜</FormLabel>
                    <FormControl>
                      <input
                        type="date"
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                        {...field}
                        readOnly={!!prefillDate}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="engineerId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>담당자</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="엔지니어 선택" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {engineers
                          .filter((e) => e.active)
                          .map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {e.name}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>사유 (선택)</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="오버라이드 사유를 입력하세요"
                        className="resize-none"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setOverrideDialogOpen(false)}
                >
                  취소
                </Button>
                <Button type="submit">추가</Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
