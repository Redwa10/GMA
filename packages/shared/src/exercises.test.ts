import { describe, expect, it } from "vitest";
import {
  EXERCISE_GUIDE_CATALOG,
  MUSCLE_GROUPS,
  filterExercises,
  getExerciseImageSrc,
} from "./exercises.js";

describe("exercise guide catalog (F25)", () => {
  it("contains 21 unique kebab-case exercises covering all 6 muscle groups (>=3 each)", () => {
    expect(EXERCISE_GUIDE_CATALOG.length).toBe(21);
    expect(MUSCLE_GROUPS.length).toBe(6);

    const ids = new Set<string>();
    const countsByGroup = new Map<string, number>();

    for (const ex of EXERCISE_GUIDE_CATALOG) {
      expect(ex.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(ids.has(ex.id)).toBe(false);
      ids.add(ex.id);
      countsByGroup.set(
        ex.muscleGroup,
        (countsByGroup.get(ex.muscleGroup) ?? 0) + 1,
      );

      // Complete EN & AM copy
      expect(ex.name.en.trim().length).toBeGreaterThan(0);
      expect(ex.name.am.trim().length).toBeGreaterThan(0);
      expect(ex.machineLabel.en.trim().length).toBeGreaterThan(0);
      expect(ex.machineLabel.am.trim().length).toBeGreaterThan(0);
      expect(ex.targetMuscles.en.trim().length).toBeGreaterThan(0);
      expect(ex.targetMuscles.am.trim().length).toBeGreaterThan(0);
      expect(ex.cues).toHaveLength(3);
      for (const cue of ex.cues) {
        expect(cue.en.trim().length).toBeGreaterThan(0);
        expect(cue.am.trim().length).toBeGreaterThan(0);
      }
      expect(ex.commonMistake.en.trim().length).toBeGreaterThan(0);
      expect(ex.commonMistake.am.trim().length).toBeGreaterThan(0);
    }

    for (const group of MUSCLE_GROUPS) {
      expect(countsByGroup.get(group.id) ?? 0).toBeGreaterThanOrEqual(3);
    }
  });

  it("maps exercise ids to convention-over-configuration /exercises/<id>.webp paths", () => {
    expect(getExerciseImageSrc("lat-pulldown")).toBe(
      "/exercises/lat-pulldown.webp",
    );
    expect(getExerciseImageSrc("leg-press")).toBe("/exercises/leg-press.webp");
  });

  it("filters by muscle group and bilingual search across name, machine, and target", () => {
    expect(
      filterExercises(EXERCISE_GUIDE_CATALOG, { muscleGroup: "back" }).length,
    ).toBe(4);
    expect(
      filterExercises(EXERCISE_GUIDE_CATALOG, { query: "Lat Pulldown" }).map(
        (e) => e.id,
      ),
    ).toEqual(["lat-pulldown"]);
    expect(
      filterExercises(EXERCISE_GUIDE_CATALOG, { query: "ላት ፑልዳውን" }).map(
        (e) => e.id,
      ),
    ).toEqual(["lat-pulldown"]);
    expect(
      filterExercises(EXERCISE_GUIDE_CATALOG, {
        muscleGroup: "legs",
        query: "hamstrings",
      }).map((e) => e.id),
    ).toEqual(["romanian-deadlift", "seated-leg-curl"]);
  });
});
