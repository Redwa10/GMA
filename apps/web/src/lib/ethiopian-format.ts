import {
  ETHIOPIAN_MONTH_NAMES_EN,
  toEthiopian,
} from "@gympass/shared/calendar";

export function formatEthiopianDate(isoDate: string): string {
  const eth = toEthiopian(isoDate);
  const monthName =
    ETHIOPIAN_MONTH_NAMES_EN[eth.month - 1] ?? `Month ${eth.month}`;
  return `${monthName} ${eth.day}, ${eth.year} E.C.`;
}

export function getInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}
