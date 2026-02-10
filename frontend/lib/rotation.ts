import {
  parseISO,
  differenceInCalendarDays,
  addDays,
  isWithinInterval,
} from "date-fns";
import type {
  RotationConfig,
  Leave,
  ManualOverride,
  ComputedScheduleEntry,
} from "./types";

function getWeekStart(date: Date, handoffDay: number): Date {
  const dayOfWeek = date.getDay();
  const diff = (dayOfWeek - handoffDay + 7) % 7;
  return addDays(date, -diff);
}

export function computeOncallForDate(
  date: string,
  config: RotationConfig,
  leaves: Leave[],
  overrides: ManualOverride[],
  engineerLookup: Map<string, { name: string; phoneNumber: string }>
): ComputedScheduleEntry | null {
  if (config.rotationOrder.length === 0) return null;

  const override = overrides.find(
    (o) => o.date === date && o.teamName === config.teamName
  );
  if (override) {
    return {
      date,
      teamName: config.teamName,
      engineerId: override.engineerId,
      engineerName: override.engineerName,
      phoneNumber: override.phoneNumber,
      source: "override",
    };
  }

  const targetDate = parseISO(date);
  const anchorDate = parseISO(config.rotationStartDate);
  const targetWeekStart = getWeekStart(targetDate, config.handoffDay);
  const anchorWeekStart = getWeekStart(anchorDate, config.handoffDay);
  const daysDiff = differenceInCalendarDays(targetWeekStart, anchorWeekStart);
  const weekIndex = Math.floor(daysDiff / 7);
  const normalizedIndex =
    ((weekIndex % config.rotationOrder.length) +
      config.rotationOrder.length) %
    config.rotationOrder.length;

  const originalEngineerId = config.rotationOrder[normalizedIndex];

  function isOnLeave(engineerId: string): boolean {
    return leaves.some(
      (leave) =>
        leave.engineerId === engineerId &&
        isWithinInterval(targetDate, {
          start: parseISO(leave.startDate),
          end: parseISO(leave.endDate),
        })
    );
  }

  let assignedId = originalEngineerId;
  let source: "rotation" | "skip" = "rotation";

  if (isOnLeave(originalEngineerId)) {
    source = "skip";
    for (let i = 1; i < config.rotationOrder.length; i++) {
      const candidateIndex =
        (normalizedIndex + i) % config.rotationOrder.length;
      const candidateId = config.rotationOrder[candidateIndex];
      if (!isOnLeave(candidateId)) {
        assignedId = candidateId;
        break;
      }
    }
  }

  const eng = engineerLookup.get(assignedId);
  return {
    date,
    teamName: config.teamName,
    engineerId: assignedId,
    engineerName: eng?.name ?? assignedId,
    phoneNumber: eng?.phoneNumber ?? "",
    source,
    originalEngineerId: source === "skip" ? originalEngineerId : undefined,
  };
}

export function computeScheduleRange(
  startDate: string,
  endDate: string,
  configs: RotationConfig[],
  leaves: Leave[],
  overrides: ManualOverride[],
  engineerLookup: Map<string, { name: string; phoneNumber: string }>
): ComputedScheduleEntry[] {
  const results: ComputedScheduleEntry[] = [];
  const start = parseISO(startDate);
  const end = parseISO(endDate);
  const days = differenceInCalendarDays(end, start) + 1;

  for (let d = 0; d < days; d++) {
    const day = addDays(start, d);
    const dateStr = day.toISOString().split("T")[0];
    for (const config of configs) {
      const entry = computeOncallForDate(
        dateStr,
        config,
        leaves,
        overrides,
        engineerLookup
      );
      if (entry) results.push(entry);
    }
  }
  return results;
}
