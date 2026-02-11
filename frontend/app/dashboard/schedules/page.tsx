"use client";

import { useState, useMemo, useCallback } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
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

import Tabs from "@cloudscape-design/components/tabs";
import Container from "@cloudscape-design/components/container";
import Header from "@cloudscape-design/components/header";
import SpaceBetween from "@cloudscape-design/components/space-between";
import Button from "@cloudscape-design/components/button";
import Box from "@cloudscape-design/components/box";
import Modal from "@cloudscape-design/components/modal";
import FormField from "@cloudscape-design/components/form-field";
import Select, { type SelectProps } from "@cloudscape-design/components/select";
import DatePicker from "@cloudscape-design/components/date-picker";
import Textarea from "@cloudscape-design/components/textarea";
import CloudscapeTable from "@cloudscape-design/components/table";
import Spinner from "@cloudscape-design/components/spinner";
import ColumnLayout from "@cloudscape-design/components/column-layout";

import { useFlash } from "@/components/cloudscape/flash-context";
import { useSchedules } from "@/hooks/use-schedules";
import { useTeams } from "@/hooks/use-teams";
import { useEngineers } from "@/hooks/use-engineers";
import { useRotation } from "@/hooks/use-rotation";
import { overrideSchema, type OverrideFormValues } from "@/lib/validators";
import type { ComputedScheduleEntry } from "@/lib/types";

import styles from "@/components/schedule-calendar.module.css";

// ─── Date format conversion helpers ─────────────────────────────────────────
// Cloudscape DatePicker uses YYYY/MM/DD, our data model uses YYYY-MM-DD

function toCloudscapeDate(isoDate: string): string {
  return isoDate.replace(/-/g, "/");
}

function fromCloudscapeDate(csDate: string): string {
  return csDate.replace(/\//g, "-");
}

// ─── Team color helpers (CSS module classes) ────────────────────────────────

const TEAM_STYLE: Record<string, string> = {
  platform: styles.teamPlatform,
  payment: styles.teamPayment,
  security: styles.teamSecurity,
};

function entryBadgeClassName(entry: ComputedScheduleEntry): string {
  if (entry.source === "override") {
    return `${styles.entryBadge} ${styles.teamOverride}`;
  }
  const teamClass = TEAM_STYLE[entry.teamName] ?? styles.teamDefault;
  return `${styles.entryBadge} ${teamClass}`;
}

function teamBadgeClassName(teamName: string): string {
  const teamClass = TEAM_STYLE[teamName] ?? styles.teamDefault;
  return `${styles.teamBadge} ${teamClass}`;
}

// ─── Day names for handoff / calendar ───────────────────────────────────────

const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];

// ─── Rotation config card (one per team) ────────────────────────────────────

function RotationConfigCard({ teamName }: { teamName: string }) {
  const { rotation, isLoading, updateRotation } = useRotation(teamName);
  const { teams } = useTeams();
  const { engineers } = useEngineers();
  const flash = useFlash();

  const [order, setOrder] = useState<string[]>([]);
  const [handoffDay, setHandoffDay] = useState<number>(1);
  const [startDate, setStartDate] = useState<string>("");
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);

  // Sync from rotation data once loaded
  if (rotation && !initialized) {
    setOrder(rotation.rotationOrder ?? []);
    setHandoffDay(rotation.handoffDay ?? 1);
    setStartDate(rotation.rotationStartDate ?? "");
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
      flash.success(`${teamName} 로테이션 설정이 저장되었습니다`);
    } catch {
      flash.error("로테이션 설정 저장에 실패했습니다");
    } finally {
      setSaving(false);
    }
  };

  // Handoff day select options
  const handoffDayOptions: SelectProps.Option[] = DAY_NAMES.map(
    (name, idx) => ({
      value: String(idx),
      label: name,
    })
  );

  const selectedHandoffDay =
    handoffDayOptions.find((o) => o.value === String(handoffDay)) ?? null;

  // Available member select options
  const availableMemberOptions: SelectProps.Option[] = availableMembers.map(
    (m) => ({
      value: m.engineerId,
      label: m.engineerName,
    })
  );

  if (isLoading) {
    return (
      <Container header={<Header variant="h3">{teamName}</Header>}>
        <Box textAlign="center" padding="l">
          <Spinner size="normal" />
          <Box variant="p" color="text-status-inactive" padding={{ top: "xs" }}>
            로딩 중...
          </Box>
        </Box>
      </Container>
    );
  }

  return (
    <Container header={<Header variant="h3">{teamName}</Header>}>
      <SpaceBetween size="m">
        {/* Rotation order list */}
        <div>
          <Box variant="h4" margin={{ bottom: "xs" }}>
            로테이션 순서
          </Box>
          {order.length === 0 ? (
            <Box variant="p" color="text-status-inactive">
              멤버가 없습니다. 아래에서 추가해주세요.
            </Box>
          ) : (
            <SpaceBetween size="xxs">
              {order.map((engId, idx) => (
                <div key={engId} className={styles.rotationItem}>
                  <span className={styles.rotationIndex}>{idx + 1}</span>
                  <span className={styles.rotationName}>
                    {engineerNameById(engId)}
                  </span>
                  <Button
                    variant="icon"
                    iconName="angle-up"
                    onClick={() => moveUp(idx)}
                    disabled={idx === 0}
                    ariaLabel="위로 이동"
                  />
                  <Button
                    variant="icon"
                    iconName="angle-down"
                    onClick={() => moveDown(idx)}
                    disabled={idx === order.length - 1}
                    ariaLabel="아래로 이동"
                  />
                  <Button
                    variant="icon"
                    iconName="close"
                    onClick={() => remove(idx)}
                    ariaLabel="제거"
                  />
                </div>
              ))}
            </SpaceBetween>
          )}

          {availableMembers.length > 0 && (
            <Box margin={{ top: "xs" }}>
              <Select
                placeholder="멤버 추가"
                options={availableMemberOptions}
                selectedOption={null}
                onChange={({ detail }) => {
                  if (detail.selectedOption.value) {
                    addMember(detail.selectedOption.value);
                  }
                }}
              />
            </Box>
          )}
        </div>

        {/* Handoff day */}
        <FormField label="교대 요일">
          <Select
            options={handoffDayOptions}
            selectedOption={selectedHandoffDay}
            onChange={({ detail }) => {
              setHandoffDay(Number(detail.selectedOption.value));
            }}
          />
        </FormField>

        {/* Rotation start date */}
        <FormField label="로테이션 기준 시작일">
          <DatePicker
            value={startDate ? toCloudscapeDate(startDate) : ""}
            onChange={({ detail }) => {
              setStartDate(fromCloudscapeDate(detail.value));
            }}
            placeholder="YYYY/MM/DD"
            openCalendarAriaLabel={(selectedDate) =>
              selectedDate
                ? `선택된 날짜: ${selectedDate}`
                : "날짜 선택"
            }
          />
        </FormField>

        {/* Save */}
        <Button
          variant="primary"
          onClick={handleSave}
          disabled={saving || order.length === 0}
          loading={saving}
          fullWidth
        >
          {saving ? "저장 중..." : "저장"}
        </Button>
      </SpaceBetween>
    </Container>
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
  const flash = useFlash();

  const [overrideDialogOpen, setOverrideDialogOpen] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string>("");

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<OverrideFormValues>({
    resolver: zodResolver(overrideSchema),
    defaultValues: { teamName: "", date: "", engineerId: "", reason: "" },
  });

  const openOverrideDialog = useCallback(
    (date?: string) => {
      reset({
        teamName: "",
        date: date ?? "",
        engineerId: "",
        reason: "",
      });
      setPrefillDate(date ?? "");
      setOverrideDialogOpen(true);
    },
    [reset]
  );

  const onOverrideSubmit = async (values: OverrideFormValues) => {
    try {
      await createOverride({
        teamName: values.teamName,
        date: values.date,
        engineerId: values.engineerId,
        reason: values.reason,
      });
      flash.success("오버라이드가 생성되었습니다");
      setOverrideDialogOpen(false);
      reset();
    } catch {
      flash.error("오버라이드 생성에 실패했습니다");
    }
  };

  const handleDeleteOverride = async (entry: ComputedScheduleEntry) => {
    const id = `${entry.teamName}::${entry.date}`;
    try {
      await deleteOverride(id);
      flash.success("오버라이드가 삭제되었습니다");
    } catch {
      flash.error("오버라이드 삭제에 실패했습니다");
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

  // ── Select options ──

  const teamOptions: SelectProps.Option[] = teams.map((t) => ({
    value: t.name,
    label: t.name,
  }));

  const engineerOptions: SelectProps.Option[] = engineers
    .filter((e) => e.active)
    .map((e) => ({
      value: e.id,
      label: e.name,
    }));

  // ── Tab content builders ──

  const calendarContent = (
    <div className={styles.calendarWrapper}>
      {/* Month navigation */}
      <div className={styles.monthNav}>
        <Button
          variant="icon"
          iconName="angle-left"
          onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
          ariaLabel="이전 달"
        />
        <span className={styles.monthTitle}>
          {format(currentMonth, "yyyy년 M월", { locale: ko })}
        </span>
        <Button
          variant="icon"
          iconName="angle-right"
          onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
          ariaLabel="다음 달"
        />
      </div>

      {isLoading ? (
        <div className={styles.loadingText}>
          <Spinner size="normal" />
          <Box variant="p" color="text-status-inactive" margin={{ top: "xs" }}>
            로딩 중...
          </Box>
        </div>
      ) : (
        <div className={styles.calendarGrid}>
          {/* Day-of-week headers */}
          {DAY_NAMES.map((d) => (
            <div key={d} className={styles.dayHeader}>
              {d}
            </div>
          ))}

          {/* Empty cells before month start */}
          {Array.from({ length: startDayOfWeek }).map((_, i) => (
            <div key={`empty-${i}`} className={styles.emptyCell} />
          ))}

          {/* Day cells */}
          {days.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const dayEntries = entriesByDate.get(dateStr) ?? [];

            return (
              <div
                key={dateStr}
                className={styles.dayCell}
                onClick={() => openOverrideDialog(dateStr)}
              >
                <span className={styles.dayNumber}>{format(day, "d")}</span>
                <div className={styles.entriesContainer}>
                  {dayEntries.map((entry) => (
                    <div
                      key={`${entry.teamName}-${entry.date}`}
                      className={entryBadgeClassName(entry)}
                      title={`${entry.teamName}: ${entry.engineerName}${entry.source === "override" ? " (오버라이드)" : ""}${entry.source === "skip" ? " (대체)" : ""}`}
                    >
                      {entry.source === "skip" && (
                        <span className={styles.skipMarker}>*</span>
                      )}
                      <span className={styles.entryName}>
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
      <div className={styles.legend}>
        <div className={styles.legendItem}>
          <span
            className={`${styles.legendSwatch} ${styles.legendSwatchPlatform}`}
          />
          platform
        </div>
        <div className={styles.legendItem}>
          <span
            className={`${styles.legendSwatch} ${styles.legendSwatchPayment}`}
          />
          payment
        </div>
        <div className={styles.legendItem}>
          <span
            className={`${styles.legendSwatch} ${styles.legendSwatchSecurity}`}
          />
          security
        </div>
        <div className={styles.legendItem}>
          <span
            className={`${styles.legendSwatch} ${styles.legendSwatchOverride}`}
          />
          오버라이드
        </div>
        <div className={styles.legendItem}>
          <span style={{ fontWeight: 700 }}>*</span>
          대체 (휴가)
        </div>
      </div>
    </div>
  );

  const rotationContent = (
    <SpaceBetween size="l">
      {teams.length === 0 ? (
        <Box textAlign="center" padding="l" color="text-status-inactive">
          등록된 팀이 없습니다
        </Box>
      ) : (
        <ColumnLayout columns={3} variant="default">
          {teams.map((team) => (
            <RotationConfigCard key={team.id} teamName={team.name} />
          ))}
        </ColumnLayout>
      )}
    </SpaceBetween>
  );

  const overridesContent = (
    <SpaceBetween size="m">
      <CloudscapeTable
        header={
          <Header
            variant="h3"
            actions={
              <Button
                variant="primary"
                iconName="add-plus"
                onClick={() => openOverrideDialog()}
              >
                오버라이드 추가
              </Button>
            }
          >
            오버라이드 목록
          </Header>
        }
        loading={isLoading}
        loadingText="로딩 중..."
        items={overrideEntries}
        empty={
          <Box textAlign="center" padding="l" color="text-status-inactive">
            이 달에 등록된 오버라이드가 없습니다
          </Box>
        }
        columnDefinitions={[
          {
            id: "team",
            header: "팀",
            cell: (item: ComputedScheduleEntry) => (
              <span className={teamBadgeClassName(item.teamName)}>
                {item.teamName}
              </span>
            ),
            width: 140,
          },
          {
            id: "date",
            header: "날짜",
            cell: (item: ComputedScheduleEntry) => item.date,
            width: 140,
          },
          {
            id: "engineer",
            header: "담당자",
            cell: (item: ComputedScheduleEntry) => item.engineerName,
            width: 160,
          },
          {
            id: "reason",
            header: "사유",
            cell: () => "-",
          },
          {
            id: "actions",
            header: "액션",
            cell: (item: ComputedScheduleEntry) => (
              <Button
                variant="icon"
                iconName="remove"
                onClick={() => handleDeleteOverride(item)}
                ariaLabel="오버라이드 삭제"
              />
            ),
            width: 80,
          },
        ]}
      />
    </SpaceBetween>
  );

  return (
    <SpaceBetween size="l">
      <Header variant="h1">스케줄 관리</Header>

      <Tabs
        tabs={[
          {
            id: "calendar",
            label: "캘린더",
            content: calendarContent,
          },
          {
            id: "rotation",
            label: "로테이션 설정",
            content: rotationContent,
          },
          {
            id: "overrides",
            label: "오버라이드",
            content: overridesContent,
          },
        ]}
      />

      {/* ── Override dialog (shared between calendar click and override tab) ── */}
      <Modal
        visible={overrideDialogOpen}
        onDismiss={() => setOverrideDialogOpen(false)}
        header="오버라이드 추가"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                variant="link"
                onClick={() => setOverrideDialogOpen(false)}
              >
                취소
              </Button>
              <Button variant="primary" onClick={() => handleSubmit(onOverrideSubmit)()}>
                추가
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <form onSubmit={(e) => e.preventDefault()}>
          <SpaceBetween size="m">
            {/* Team select */}
            <Controller
              control={control}
              name="teamName"
              render={({ field }) => (
                <FormField
                  label="팀"
                  errorText={errors.teamName?.message}
                >
                  <Select
                    placeholder="팀 선택"
                    options={teamOptions}
                    selectedOption={
                      field.value
                        ? teamOptions.find((o) => o.value === field.value) ??
                          null
                        : null
                    }
                    onChange={({ detail }) => {
                      field.onChange(detail.selectedOption.value ?? "");
                    }}
                  />
                </FormField>
              )}
            />

            {/* Date picker */}
            <Controller
              control={control}
              name="date"
              render={({ field }) => (
                <FormField
                  label="날짜"
                  errorText={errors.date?.message}
                >
                  <DatePicker
                    value={field.value ? toCloudscapeDate(field.value) : ""}
                    onChange={({ detail }) => {
                      field.onChange(fromCloudscapeDate(detail.value));
                    }}
                    placeholder="YYYY/MM/DD"
                    disabled={!!prefillDate}
                    openCalendarAriaLabel={(selectedDate) =>
                      selectedDate
                        ? `선택된 날짜: ${selectedDate}`
                        : "날짜 선택"
                    }
                  />
                </FormField>
              )}
            />

            {/* Engineer select */}
            <Controller
              control={control}
              name="engineerId"
              render={({ field }) => (
                <FormField
                  label="담당자"
                  errorText={errors.engineerId?.message}
                >
                  <Select
                    placeholder="엔지니어 선택"
                    options={engineerOptions}
                    selectedOption={
                      field.value
                        ? engineerOptions.find(
                            (o) => o.value === field.value
                          ) ?? null
                        : null
                    }
                    onChange={({ detail }) => {
                      field.onChange(detail.selectedOption.value ?? "");
                    }}
                  />
                </FormField>
              )}
            />

            {/* Reason textarea */}
            <Controller
              control={control}
              name="reason"
              render={({ field }) => (
                <FormField
                  label="사유 (선택)"
                  errorText={errors.reason?.message}
                >
                  <Textarea
                    value={field.value ?? ""}
                    onChange={({ detail }) => {
                      field.onChange(detail.value);
                    }}
                    placeholder="오버라이드 사유를 입력하세요"
                  />
                </FormField>
              )}
            />
          </SpaceBetween>
        </form>
      </Modal>
    </SpaceBetween>
  );
}
