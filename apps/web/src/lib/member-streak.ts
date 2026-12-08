import { todayInGymTz } from "@gympass/shared";

function getMondayIso(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0=Sun, 1=Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMonday);
  return dt.toISOString().slice(0, 10);
}

function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split("-").map((n) => Number.parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export interface WeeklyStreakSummary {
  visitsThisWeek: number;
  weeklyGoal: number;
  goalMetThisWeek: boolean;
  consecutiveWeeks: number;
}

/**
 * Computes Monday–Sunday weekly goal progress and consecutive-week streak in the gym's timezone.
 * Only valid `admitted` and `override` check-in timestamps should be passed in.
 */
export function computeWeeklyStreak(params: {
  checkInTimestamps: string[];
  todayIso: string;
  timezone: string;
  weeklyGoal: number;
}): WeeklyStreakSummary {
  const goal = Math.max(1, params.weeklyGoal || 3);
  const currentMonday = getMondayIso(params.todayIso);

  const countsByMonday = new Map<string, number>();
  for (const ts of params.checkInTimestamps) {
    const localDate = todayInGymTz(params.timezone, new Date(ts));
    const monday = getMondayIso(localDate);
    countsByMonday.set(monday, (countsByMonday.get(monday) ?? 0) + 1);
  }

  const visitsThisWeek = countsByMonday.get(currentMonday) ?? 0;
  const goalMetThisWeek = visitsThisWeek >= goal;

  let consecutiveWeeks = 0;
  let cursorMonday = goalMetThisWeek
    ? currentMonday
    : addDaysIso(currentMonday, -7);

  while ((countsByMonday.get(cursorMonday) ?? 0) >= goal) {
    consecutiveWeeks += 1;
    cursorMonday = addDaysIso(cursorMonday, -7);
    if (consecutiveWeeks > 520) break;
  }

  return {
    visitsThisWeek,
    weeklyGoal: goal,
    goalMetThisWeek,
    consecutiveWeeks,
  };
}
