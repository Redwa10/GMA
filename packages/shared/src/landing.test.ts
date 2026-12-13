import { describe, expect, it } from "vitest";
import {
  getAmenityLabel,
  GYM_AMENITY_PRESETS,
  isReservedGymSlug,
  normalizeSocialHandle,
} from "./landing.js";

describe("F28 public gym landing helpers", () => {
  it("blocks reserved system slugs and allows normal gym slugs", () => {
    expect(isReservedGymSlug("admin")).toBe(true);
    expect(isReservedGymSlug("LOGIN")).toBe(true);
    expect(isReservedGymSlug("billing")).toBe(true);
    expect(isReservedGymSlug("m")).toBe(true);
    expect(isReservedGymSlug("api")).toBe(true);
    expect(isReservedGymSlug("adama-iron-gym")).toBe(false);
    expect(isReservedGymSlug("bole-fitness")).toBe(false);
  });

  it("exposes 10 bilingual amenity presets including Steam / Sauna and Ladies-Only Hours", () => {
    expect(GYM_AMENITY_PRESETS).toHaveLength(10);
    expect(
      GYM_AMENITY_PRESETS.some((a) => a.key === "Steam / Sauna"),
    ).toBe(true);
    expect(
      GYM_AMENITY_PRESETS.some((a) => a.key === "Ladies-Only Hours"),
    ).toBe(true);
    for (const preset of GYM_AMENITY_PRESETS) {
      expect(preset.en.trim().length).toBeGreaterThan(0);
      expect(preset.am.trim().length).toBeGreaterThan(0);
    }

    expect(getAmenityLabel("Steam / Sauna", "am").label).toBe("ስቲም እና ሳውና");
    expect(getAmenityLabel("Ladies-Only Hours", "am").label).toBe(
      "የሴቶች ብቻ ሰዓት",
    );
    expect(getAmenityLabel("Custom Juice Bar", "am")).toEqual({
      label: "Custom Juice Bar",
      icon: "check_circle",
    });
  });

  it("normalizes Telegram and TikTok handles cleanly", () => {
    expect(normalizeSocialHandle("@adamagym")).toBe("adamagym");
    expect(normalizeSocialHandle("https://t.me/adamagym/")).toBe("adamagym");
    expect(normalizeSocialHandle("https://www.tiktok.com/@adamagym")).toBe(
      "adamagym",
    );
    expect(normalizeSocialHandle("   ")).toBeNull();
    expect(normalizeSocialHandle(null)).toBeNull();
  });
});
