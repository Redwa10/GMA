"use client";

import {
  ETHIOPIAN_MONTH_NAMES_EN,
  daysInEthiopianMonth,
  fromEthiopian,
  toEthiopian,
} from "@gympass/shared/calendar";

interface EthiopianDatePickerProps {
  idPrefix?: string;
  label: string;
  value: string;
  minDate?: string;
  maxDate?: string;
  onChange: (isoDate: string) => void;
}

export function EthiopianDatePicker({
  idPrefix = "eth-date",
  label,
  value,
  minDate,
  maxDate,
  onChange,
}: EthiopianDatePickerProps) {
  const eth = toEthiopian(value);
  const maxDayInMonth = daysInEthiopianMonth(eth.year, eth.month);
  const years = [eth.year - 1, eth.year, eth.year + 1];

  const outOfRange =
    (minDate !== undefined && value < minDate) ||
    (maxDate !== undefined && value > maxDate);

  function updateDate(nextYear: number, nextMonth: number, nextDay: number) {
    const maxDays = daysInEthiopianMonth(nextYear, nextMonth);
    const clampedDay = Math.min(nextDay, maxDays);
    onChange(fromEthiopian(nextYear, nextMonth, clampedDay));
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-semibold uppercase tracking-wider text-on-surface-variant">
          {label}
        </span>
        <span className="text-[11px] font-semibold text-on-surface-variant">
          Gregorian: {value}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <select
          id={`${idPrefix}-month`}
          aria-label={`${label} Ethiopian month`}
          value={eth.month}
          onChange={(e) =>
            updateDate(eth.year, Number(e.target.value), eth.day)
          }
          className="h-[50px] px-3 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary cursor-pointer"
        >
          {ETHIOPIAN_MONTH_NAMES_EN.map((name, idx) => (
            <option key={name} value={idx + 1}>
              {name} ({idx + 1})
            </option>
          ))}
        </select>

        <select
          id={`${idPrefix}-day`}
          aria-label={`${label} Ethiopian day`}
          value={eth.day}
          onChange={(e) =>
            updateDate(eth.year, eth.month, Number(e.target.value))
          }
          className="h-[50px] px-3 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary cursor-pointer"
        >
          {Array.from({ length: maxDayInMonth }, (_, i) => i + 1).map((day) => (
            <option key={day} value={day}>
              Day {day}
            </option>
          ))}
        </select>

        <select
          id={`${idPrefix}-year`}
          aria-label={`${label} Ethiopian year`}
          value={eth.year}
          onChange={(e) =>
            updateDate(Number(e.target.value), eth.month, eth.day)
          }
          className="h-[50px] px-3 rounded-xl bg-surface-container-low text-on-surface font-semibold text-[14px] border border-outline-variant/50 focus:outline-none focus:border-primary cursor-pointer"
        >
          {years.map((year) => (
            <option key={year} value={year}>
              {year} E.C.
            </option>
          ))}
        </select>
      </div>

      {outOfRange && minDate && maxDate && (
        <span className="text-[12px] font-semibold text-error">
          Start date must be within 30 days of today ({minDate} to {maxDate}).
        </span>
      )}
    </div>
  );
}
