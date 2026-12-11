import { describe, expect, it } from "vitest";
import {
  calculateBmi,
  calculateProgressStats,
  mondayOfIsoWeek,
  summarizeWeightChange,
  type WeightLogEntry,
} from "./progress.js";

describe("calculateBmi", () => {
  it("classifies underweight (< 18.5) as amber", () => {
    const res = calculateBmi(52, 170); // 17.99 -> 18.0
    expect(res).toEqual({ bmi: 18.0, category: "underweight", tone: "amber" });
  });

  it("classifies exact 18.5 boundary as normal / green", () => {
    // 53.465 / 1.7^2 = 18.5
    const res = calculateBmi(53.5, 170);
    expect(res).toEqual({ bmi: 18.5, category: "normal", tone: "green" });
  });

  it("classifies 24.9 as normal / green and 25.0 as overweight / orange", () => {
    // 71.96 / 1.7^2 = 24.9
    const normalHigh = calculateBmi(71.96, 170);
    expect(normalHigh).toEqual({ bmi: 24.9, category: "normal", tone: "green" });

    // 72.25 / 1.7^2 = 25.0
    const overweightLow = calculateBmi(72.25, 170);
    expect(overweightLow).toEqual({
      bmi: 25.0,
      category: "overweight",
      tone: "orange",
    });
  });

  it("classifies 29.9 as overweight / orange and 30.0 as obese / red", () => {
    // 86.41 / 1.7^2 = 29.9
    const overweightHigh = calculateBmi(86.41, 170);
    expect(overweightHigh).toEqual({
      bmi: 29.9,
      category: "overweight",
      tone: "orange",
    });

    // 86.7 / 1.7^2 = 30.0
    const obeseLow = calculateBmi(86.7, 170);
    expect(obeseLow).toEqual({ bmi: 30.0, category: "obese", tone: "red" });
  });

  it("returns null for out-of-range or non-finite inputs", () => {
    expect(calculateBmi(20, 170)).toBeNull();
    expect(calculateBmi(360, 170)).toBeNull();
    expect(calculateBmi(70, 90)).toBeNull();
    expect(calculateBmi(70, 260)).toBeNull();
    expect(calculateBmi(Number.NaN, 170)).toBeNull();
  });
});

describe("mondayOfIsoWeek", () => {
  it("maps every weekday to its ISO Monday", () => {
    expect(mondayOfIsoWeek("2026-12-07")).toBe("2026-12-07"); // Mon
    expect(mondayOfIsoWeek("2026-12-10")).toBe("2026-12-07"); // Thu
    expect(mondayOfIsoWeek("2026-12-13")).toBe("2026-12-07"); // Sun
    expect(mondayOfIsoWeek("2026-12-14")).toBe("2026-12-14"); // Next Mon
  });
});

describe("calculateProgressStats", () => {
  it("handles empty check-ins cleanly", () => {
    const stats = calculateProgressStats({
      checkInTimestamps: [],
      todayIso: "2026-12-11",
    });
    expect(stats.currentWeeklyStreak).toBe(0);
    expect(stats.longestWeeklyStreak).toBe(0);
    expect(stats.currentWeekVisits).toBe(0);
    expect(stats.totalAdmittedVisits).toBe(0);
    expect(stats.visitsThisMonth).toBe(0);
    expect(stats.milestones.every((m) => !m.unlocked)).toBe(true);
  });

  it("forgives an in-progress current week with < 2 visits while preserving prior streak", () => {
    // Today: Thu 2026-12-10 (week of 2026-12-07)
    // Current week: 1 visit
    // Prev week (2026-11-30): 2 visits
    // 2 weeks ago (2026-11-23): 3 visits
    // 3 weeks ago (2026-11-16): 1 visit (breaks streak)
    const stats = calculateProgressStats({
      todayIso: "2026-12-10",
      checkInTimestamps: [
        "2026-12-08T07:00:00+03:00",
        "2026-12-01T07:00:00+03:00",
        "2026-12-03T07:00:00+03:00",
        "2026-11-24T07:00:00+03:00",
        "2026-11-25T07:00:00+03:00",
        "2026-11-27T07:00:00+03:00",
        "2026-11-17T07:00:00+03:00",
      ],
    });
    expect(stats.currentWeekVisits).toBe(1);
    expect(stats.currentWeeklyStreak).toBe(2);
    expect(stats.longestWeeklyStreak).toBe(2);
    expect(stats.totalAdmittedVisits).toBe(7);
    expect(stats.milestones.find((m) => m.id === "first_visit")?.unlocked).toBe(
      true,
    );
    expect(stats.milestones.find((m) => m.id === "visits_10")?.unlocked).toBe(
      false,
    );
  });

  it("counts the current week once >= 2 visits are logged and unlocks 4-week + 10-visit milestones", () => {
    // Today: Fri 2026-12-11. Four consecutive weeks (Nov 16, Nov 23, Nov 30, Dec 7) with 3 visits each = 12 visits.
    const timestamps = [
      // Week 1 (Nov 16)
      "2026-11-16T08:00:00+03:00",
      "2026-11-18T08:00:00+03:00",
      "2026-11-20T08:00:00+03:00",
      // Week 2 (Nov 23)
      "2026-11-23T08:00:00+03:00",
      "2026-11-25T08:00:00+03:00",
      "2026-11-27T08:00:00+03:00",
      // Week 3 (Nov 30)
      "2026-11-30T08:00:00+03:00",
      "2026-12-02T08:00:00+03:00",
      "2026-12-04T08:00:00+03:00",
      // Week 4 (Dec 7 - current week)
      "2026-12-07T08:00:00+03:00",
      "2026-12-09T08:00:00+03:00",
      "2026-12-11T08:00:00+03:00",
    ];
    const stats = calculateProgressStats({
      todayIso: "2026-12-11",
      checkInTimestamps: timestamps,
    });
    expect(stats.currentWeekVisits).toBe(3);
    expect(stats.currentWeeklyStreak).toBe(4);
    expect(stats.longestWeeklyStreak).toBe(4);
    expect(stats.totalAdmittedVisits).toBe(12);
    expect(stats.milestones.find((m) => m.id === "visits_10")?.unlocked).toBe(
      true,
    );
    expect(stats.milestones.find((m) => m.id === "streak_4w")?.unlocked).toBe(
      true,
    );
    expect(stats.milestones.find((m) => m.id === "streak_12w")?.unlocked).toBe(
      false,
    );
  });

  it("resets currentWeeklyStreak to 0 when both current and previous weeks are missed", () => {
    const stats = calculateProgressStats({
      todayIso: "2026-12-11",
      checkInTimestamps: [
        "2026-11-16T08:00:00+03:00",
        "2026-11-18T08:00:00+03:00",
        "2026-11-23T08:00:00+03:00",
        "2026-11-25T08:00:00+03:00",
      ],
    });
    expect(stats.currentWeeklyStreak).toBe(0);
    expect(stats.longestWeeklyStreak).toBe(2);
  });
});

describe("summarizeWeightChange", () => {
  it("handles empty logs", () => {
    expect(summarizeWeightChange([])).toEqual({
      latestWeightKg: null,
      latestRecordedOn: null,
      deltaFromPreviousKg: null,
      deltaFromStartKg: null,
      count: 0,
    });
  });

  it("handles a single entry without deltas", () => {
    const logs: WeightLogEntry[] = [
      { id: "1", weight_kg: 76.5, height_cm: 175, recorded_on: "2026-12-01" },
    ];
    expect(summarizeWeightChange(logs)).toEqual({
      latestWeightKg: 76.5,
      latestRecordedOn: "2026-12-01",
      deltaFromPreviousKg: null,
      deltaFromStartKg: null,
      count: 1,
    });
  });

  it("computes deltas from unsorted logs accurately", () => {
    const logs: WeightLogEntry[] = [
      { id: "2", weight_kg: 74.8, height_cm: 175, recorded_on: "2026-12-10" },
      { id: "1", weight_kg: 78.0, height_cm: 175, recorded_on: "2026-11-20" },
      { id: "3", weight_kg: 75.3, height_cm: 175, recorded_on: "2026-12-03" },
    ];
    expect(summarizeWeightChange(logs)).toEqual({
      latestWeightKg: 74.8,
      latestRecordedOn: "2026-12-10",
      deltaFromPreviousKg: -0.5,
      deltaFromStartKg: -3.2,
      count: 3,
    });
  });
});
