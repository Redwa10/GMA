import type { CSSProperties } from "react";

export type GymThemePresetId =
  | "emerald"
  | "cobalt"
  | "crimson"
  | "amber"
  | "violet"
  | "obsidian"
  | "custom";

export interface GymThemePresetOption {
  id: Exclude<GymThemePresetId, "custom">;
  label: string;
  hex: string;
}

export const DEFAULT_GYM_THEME_PRESET: GymThemePresetId = "emerald";
export const DEFAULT_GYM_PRIMARY_COLOR = "#006a63";
export const HEX_COLOR_REGEX = /^#[0-9a-f]{6}$/;

export const GYM_THEME_PRESETS: readonly GymThemePresetOption[] = [
  { id: "emerald", label: "Emerald", hex: "#006a63" },
  { id: "cobalt", label: "Cobalt", hex: "#1d4ed8" },
  { id: "crimson", label: "Crimson", hex: "#b91c1c" },
  { id: "amber", label: "Amber", hex: "#b45309" },
  { id: "violet", label: "Violet", hex: "#6d28d9" },
  { id: "obsidian", label: "Obsidian", hex: "#1e293b" },
] as const;

export function normalizeHexColor(input: string | null | undefined): string {
  const cleaned = (input ?? "").trim().toLowerCase();
  if (HEX_COLOR_REGEX.test(cleaned)) {
    return cleaned;
  }
  return DEFAULT_GYM_PRIMARY_COLOR;
}

export function normalizeThemePreset(
  input: string | null | undefined,
): GymThemePresetId {
  const cleaned = (input ?? "").trim().toLowerCase();
  if (
    cleaned === "emerald" ||
    cleaned === "cobalt" ||
    cleaned === "crimson" ||
    cleaned === "amber" ||
    cleaned === "violet" ||
    cleaned === "obsidian" ||
    cleaned === "custom"
  ) {
    return cleaned;
  }
  return DEFAULT_GYM_THEME_PRESET;
}

function hexToRgb(hex: string): [number, number, number] {
  const normalized = normalizeHexColor(hex);
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return [r, g, b];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function mixHex(hexA: string, hexB: string, weightB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    r1 * (1 - w) + r2 * w,
    g1 * (1 - w) + g2 * w,
    b1 * (1 - w) + b2 * w,
  );
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastingForeground(hex: string): "#ffffff" | "#111827" {
  const whiteRatio = getContrastRatio(hex, "#ffffff");
  const darkRatio = getContrastRatio(hex, "#111827");
  return whiteRatio >= darkRatio ? "#ffffff" : "#111827";
}

export interface GymThemePalette {
  primary: string;
  primaryHover: string;
  primaryContainer: string;
  onPrimary: "#ffffff" | "#111827";
  onPrimaryContainer: string;
  primaryFixed: string;
  primaryFixedDim: string;
  onPrimaryFixed: string;
  onPrimaryFixedVariant: string;
  inversePrimary: string;
  bg: string;
  tint: string;
  border: string;
  contrastRatio: number;
}

export function buildGymThemePalette(
  primaryColor?: string | null,
): GymThemePalette {
  const primary = normalizeHexColor(primaryColor);
  const isDefaultEmerald = primary === DEFAULT_GYM_PRIMARY_COLOR;
  const onPrimary = getContrastingForeground(primary);
  const contrastRatio = getContrastRatio(primary, onPrimary);

  if (isDefaultEmerald) {
    return {
      primary: "#006a63",
      primaryHover: "#00504a",
      primaryContainer: "#09b4a8",
      onPrimary: "#ffffff",
      onPrimaryContainer: "#003f3a",
      primaryFixed: "#72f7ea",
      primaryFixedDim: "#50dbce",
      onPrimaryFixed: "#00201d",
      onPrimaryFixedVariant: "#00504a",
      inversePrimary: "#50dbce",
      bg: "#f4fbf8",
      tint: "#eff5f3",
      border: "#bbcac7",
      contrastRatio,
    };
  }

  return {
    primary,
    primaryHover: mixHex(primary, "#000000", 0.16),
    primaryContainer: mixHex(primary, "#ffffff", 0.12),
    onPrimary,
    onPrimaryContainer: mixHex(primary, "#000000", 0.45),
    primaryFixed: mixHex(primary, "#ffffff", 0.82),
    primaryFixedDim: mixHex(primary, "#ffffff", 0.68),
    onPrimaryFixed: mixHex(primary, "#000000", 0.65),
    onPrimaryFixedVariant: mixHex(primary, "#000000", 0.25),
    inversePrimary: mixHex(primary, "#ffffff", 0.45),
    bg: mixHex(primary, "#ffffff", 0.955),
    tint: mixHex(primary, "#ffffff", 0.91),
    border: mixHex(primary, "#ffffff", 0.76),
    contrastRatio,
  };
}

export function buildGymThemeStyle(
  primaryColor?: string | null,
): CSSProperties {
  const p = buildGymThemePalette(primaryColor);
  return {
    "--gym-primary": p.primary,
    "--gym-primary-hover": p.primaryHover,
    "--gym-primary-container": p.primaryContainer,
    "--gym-on-primary": p.onPrimary,
    "--gym-on-primary-container": p.onPrimaryContainer,
    "--gym-primary-fixed": p.primaryFixed,
    "--gym-primary-fixed-dim": p.primaryFixedDim,
    "--gym-on-primary-fixed": p.onPrimaryFixed,
    "--gym-on-primary-fixed-variant": p.onPrimaryFixedVariant,
    "--gym-inverse-primary": p.inversePrimary,
    "--gym-bg": p.bg,
    "--gym-tint": p.tint,
    "--gym-border": p.border,
  } as CSSProperties;
}
