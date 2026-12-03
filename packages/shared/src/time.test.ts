import { describe, expect, it } from "vitest";
import { DEFAULT_GYM_TIMEZONE, formatTime, todayInGymTz } from "./time.js";

describe("time helpers", () => {
  it("computes todayInGymTz as YYYY-MM-DD in the gym's timezone", () => {
    // 2026-09-10T22:30:00Z is 2026-09-11 01:30:00 in Africa/Addis_Ababa (UTC+3)
    const instant = new Date("2026-09-10T22:30:00.000Z");
    expect(todayInGymTz(DEFAULT_GYM_TIMEZONE, instant)).toBe("2026-09-11");
    expect(todayInGymTz("UTC", instant)).toBe("2026-09-10");
  });

  it("formats standard 12-hour clock times in gym timezone", () => {
    // Africa/Addis_Ababa is UTC+3
    expect(formatTime("2026-09-11T04:05:00.000Z", "standard")).toBe("7:05 AM");
    expect(formatTime("2026-09-11T10:00:00.000Z", "standard")).toBe("1:00 PM");
    expect(formatTime("2026-09-11T09:00:00.000Z", "standard")).toBe("12:00 PM");
    expect(formatTime("2026-09-11T21:00:00.000Z", "standard")).toBe("12:00 AM");
  });

  it("formats Ethiopian 12-hour shifted clock with English and Amharic period labels", () => {
    // 07:00 EAT -> 1:00 morning / ጠዋት
    expect(formatTime("2026-09-11T04:00:00.000Z", "ethiopian")).toBe("1:00 morning");
    expect(formatTime("2026-09-11T04:00:00.000Z", "ethiopian", { locale: "am" })).toBe(
      "1:00 ጠዋት",
    );

    // 06:00 EAT -> 12:00 morning / ጠዋት
    expect(formatTime("2026-09-11T03:00:00.000Z", "ethiopian")).toBe("12:00 morning");

    // 13:00 EAT -> 7:00 afternoon / ቀን
    expect(formatTime("2026-09-11T10:00:00.000Z", "ethiopian")).toBe("7:00 afternoon");
    expect(formatTime("2026-09-11T10:00:00.000Z", "ethiopian", { locale: "am" })).toBe("7:00 ቀን");

    // 19:00 EAT -> 1:00 evening / ማታ
    expect(formatTime("2026-09-11T16:00:00.000Z", "ethiopian")).toBe("1:00 evening");
    expect(formatTime("2026-09-11T16:00:00.000Z", "ethiopian", { locale: "am" })).toBe("1:00 ማታ");

    // 01:00 EAT -> 7:00 night / ሌሊት
    expect(formatTime("2026-09-10T22:00:00.000Z", "ethiopian")).toBe("7:00 night");
    expect(formatTime("2026-09-10T22:00:00.000Z", "ethiopian", { locale: "am" })).toBe(
      "7:00 ሌሊት",
    );
  });
});
