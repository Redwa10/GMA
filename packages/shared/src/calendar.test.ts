import { describe, expect, it } from "vitest";
import {
  ETHIOPIAN_MONTH_NAMES_AM,
  ETHIOPIAN_MONTH_NAMES_EN,
  ethiopianMonthRange,
  fromEthiopian,
  isEthiopianLeapYear,
  toEthiopian,
} from "./calendar.js";

describe("Ethiopian calendar", () => {
  it("identifies Ethiopian leap years when year % 4 === 3", () => {
    expect(isEthiopianLeapYear(2015)).toBe(true);
    expect(isEthiopianLeapYear(2016)).toBe(false);
    expect(isEthiopianLeapYear(2017)).toBe(false);
    expect(isEthiopianLeapYear(2018)).toBe(false);
    expect(isEthiopianLeapYear(2019)).toBe(true);
    expect(isEthiopianLeapYear(2020)).toBe(false);
  });

  it("provides 13 month names in English and Amharic", () => {
    expect(ETHIOPIAN_MONTH_NAMES_EN).toHaveLength(13);
    expect(ETHIOPIAN_MONTH_NAMES_AM).toHaveLength(13);
    expect(ETHIOPIAN_MONTH_NAMES_EN[0]).toBe("Meskerem");
    expect(ETHIOPIAN_MONTH_NAMES_EN[11]).toBe("Nehase");
    expect(ETHIOPIAN_MONTH_NAMES_EN[12]).toBe("Pagume");
    expect(ETHIOPIAN_MONTH_NAMES_AM[0]).toBe("መስከረም");
    expect(ETHIOPIAN_MONTH_NAMES_AM[12]).toBe("ጳጉሜ");
  });

  it("matches all verified Gregorian <-> Ethiopian calendar vectors", () => {
    const vectors = [
      { gregorian: "2023-09-11", ethiopian: { year: 2015, month: 13, day: 6 } },
      { gregorian: "2023-09-12", ethiopian: { year: 2016, month: 1, day: 1 } },
      { gregorian: "2024-09-10", ethiopian: { year: 2016, month: 13, day: 5 } },
      { gregorian: "2024-09-11", ethiopian: { year: 2017, month: 1, day: 1 } },
      { gregorian: "2025-09-11", ethiopian: { year: 2018, month: 1, day: 1 } },
      { gregorian: "2026-09-11", ethiopian: { year: 2019, month: 1, day: 1 } },
      { gregorian: "2027-09-11", ethiopian: { year: 2019, month: 13, day: 6 } },
      { gregorian: "2027-09-12", ethiopian: { year: 2020, month: 1, day: 1 } },
    ] as const;

    for (const v of vectors) {
      expect(toEthiopian(v.gregorian)).toMatchObject(v.ethiopian);
      expect(fromEthiopian(v.ethiopian.year, v.ethiopian.month, v.ethiopian.day)).toBe(
        v.gregorian,
      );
    }
  });

  it("computes exact Ethiopian month ranges including 5-day and 6-day Pagume", () => {
    expect(ethiopianMonthRange(2016, 1)).toEqual({
      startDate: "2023-09-12",
      endDate: "2023-10-11",
      days: 30,
    });
    expect(ethiopianMonthRange(2016, 13)).toEqual({
      startDate: "2024-09-06",
      endDate: "2024-09-10",
      days: 5,
    });
    expect(ethiopianMonthRange(2019, 13)).toEqual({
      startDate: "2027-09-06",
      endDate: "2027-09-11",
      days: 6,
    });
  });

  it("round-trips every Gregorian date from 1900-01-01 to 2100-12-31", () => {
    const startMs = Date.UTC(1900, 0, 1);
    const endMs = Date.UTC(2100, 11, 31);
    const dayMs = 86_400_000;

    let prev = toEthiopian("1900-01-01");
    expect(fromEthiopian(prev.year, prev.month, prev.day)).toBe("1900-01-01");

    for (let ms = startMs + dayMs; ms <= endMs; ms += dayMs) {
      const d = new Date(ms);
      const iso = d.toISOString().slice(0, 10);
      const eth = toEthiopian(iso);
      expect(fromEthiopian(eth.year, eth.month, eth.day)).toBe(iso);

      // Verify monotonic day-by-day progression across months, Pagume, and years
      if (eth.year === prev.year && eth.month === prev.month) {
        expect(eth.day).toBe(prev.day + 1);
      } else if (eth.year === prev.year) {
        expect(eth.month).toBe(prev.month + 1);
        expect(eth.day).toBe(1);
      } else {
        expect(eth.year).toBe(prev.year + 1);
        expect(prev.month).toBe(13);
        expect(prev.day).toBe(isEthiopianLeapYear(prev.year) ? 6 : 5);
        expect(eth.month).toBe(1);
        expect(eth.day).toBe(1);
      }
      prev = eth;
    }
  });

  it("rejects invalid Gregorian and Ethiopian dates", () => {
    expect(() => toEthiopian("2023-02-29")).toThrow();
    expect(() => toEthiopian("2023-9-12")).toThrow();
    expect(() => toEthiopian("invalid")).toThrow();
    expect(() => fromEthiopian(2016, 13, 6)).toThrow();
    expect(() => fromEthiopian(2016, 14, 1)).toThrow();
    expect(() => fromEthiopian(2016, 1, 31)).toThrow();
    expect(() => ethiopianMonthRange(2016, 0)).toThrow();
    expect(() => ethiopianMonthRange(2016, 14)).toThrow();
  });
});
