import { describe, expect, it } from "vitest";
import {
  BUSYNESS_PROFILE_END_HOUR,
  BUSYNESS_PROFILE_START_HOUR,
  BUSYNESS_WINDOW_MINS,
  DEFAULT_BUSY_THRESHOLD,
  MIN_BUSY_THRESHOLD,
  classifyBusynessLevel,
  findQuietestWindow,
  formatBusynessHourLabel,
} from "./busyness.js";

describe("gym busyness helpers", () => {
  it("exposes named constants matching A21", () => {
    expect(DEFAULT_BUSY_THRESHOLD).toBe(25);
    expect(MIN_BUSY_THRESHOLD).toBe(5);
    expect(BUSYNESS_WINDOW_MINS).toBe(90);
    expect(BUSYNESS_PROFILE_START_HOUR).toBe(6);
    expect(BUSYNESS_PROFILE_END_HOUR).toBe(22);
  });

  it("classifies quiet (<40%), moderate (40-79%), and busy (>=80%) at exact boundaries", () => {
    // Threshold 25: 40% = 10, 80% = 20
    expect(classifyBusynessLevel(0, 25)).toBe("quiet");
    expect(classifyBusynessLevel(9, 25)).toBe("quiet");
    expect(classifyBusynessLevel(10, 25)).toBe("moderate");
    expect(classifyBusynessLevel(19, 25)).toBe("moderate");
    expect(classifyBusynessLevel(20, 25)).toBe("busy");
    expect(classifyBusynessLevel(40, 25)).toBe("busy");

    // Minimum threshold 5: 40% = 2, 80% = 4
    expect(classifyBusynessLevel(1, 5)).toBe("quiet");
    expect(classifyBusynessLevel(2, 5)).toBe("moderate");
    expect(classifyBusynessLevel(3, 5)).toBe("moderate");
    expect(classifyBusynessLevel(4, 5)).toBe("busy");
  });

  it("formats compact hour labels for standard and Ethiopian clock styles", () => {
    expect(formatBusynessHourLabel(6, "standard", "en")).toBe("6a");
    expect(formatBusynessHourLabel(12, "standard", "en")).toBe("12p");
    expect(formatBusynessHourLabel(18, "standard", "en")).toBe("6p");
    expect(formatBusynessHourLabel(22, "standard", "en")).toBe("10p");
    expect(formatBusynessHourLabel(6, "ethiopian", "am")).toBe("12ሰ");
    expect(formatBusynessHourLabel(7, "ethiopian", "am")).toBe("1ሰ");
  });

  it("finds the quietest 2-hour window between 06:00 and 21:00 (or null when empty)", () => {
    const emptyProfile = Array.from({ length: 17 }, (_, i) => ({
      hour: 6 + i,
      avg_count: 0,
    }));
    expect(findQuietestWindow(emptyProfile)).toBeNull();
    expect(findQuietestWindow([])).toBeNull();

    const profile = Array.from({ length: 17 }, (_, i) => {
      const hour = 6 + i;
      // Dip at 13:00 and 14:00 (window 13:00 - 15:00)
      const avg = hour === 13 ? 0.5 : hour === 14 ? 0.5 : 8.0;
      return { hour, avg_count: avg };
    });
    expect(findQuietestWindow(profile)).toEqual({ startHour: 13, endHour: 15 });
  });
});
