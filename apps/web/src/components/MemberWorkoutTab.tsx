"use client";

import { useMemo, useState } from "react";
import {
  EXERCISE_GUIDE_CATALOG,
  filterExercises,
  MUSCLE_GROUPS,
  type ExerciseGuideItem,
  type MuscleGroupId,
} from "@gympass/shared";
import { MEMBER_STRINGS, type MemberLocale } from "@/lib/member-i18n";
import { ExerciseGuideArtwork } from "@/components/ExerciseGuideArtwork";

interface MemberWorkoutTabProps {
  locale: MemberLocale;
}

export function MemberWorkoutTab({ locale }: MemberWorkoutTabProps) {
  const t = MEMBER_STRINGS[locale];
  const [selectedGroup, setSelectedGroup] = useState<MuscleGroupId | "all">(
    "all",
  );
  const [query, setQuery] = useState("");
  const [activeExercise, setActiveExercise] =
    useState<ExerciseGuideItem | null>(null);

  const filtered = useMemo(
    () =>
      filterExercises(EXERCISE_GUIDE_CATALOG, {
        muscleGroup: selectedGroup,
        query,
      }),
    [query, selectedGroup],
  );

  return (
    <>
      {/* Header & Search */}
      <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-xs p-5 flex flex-col gap-3.5">
        <div>
          <h2 className="text-[18px] font-extrabold text-[#161d1c] leading-tight">
            {t.workoutTitle}
          </h2>
          <p className="text-[12px] text-[#6c7a77] mt-0.5">
            {t.workoutSubtitle}
          </p>
        </div>

        <div className="relative">
          <span className="material-symbols-outlined text-[20px] text-[#6c7a77] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.workoutSearchPlaceholder}
            className="w-full h-11 pl-10 pr-3.5 rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[14px] text-[#161d1c] placeholder:text-[#6c7a77] focus:outline-none focus:ring-2 focus:ring-[var(--gym-primary)]/30"
          />
        </div>

        {/* Muscle Group Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setSelectedGroup("all")}
            className={`min-h-[38px] px-3.5 rounded-full text-[12px] font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              selectedGroup === "all"
                ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)] shadow-xs"
                : "bg-[var(--gym-tint)] text-[#3c4947]"
            }`}
          >
            {t.workoutAllMuscles} ({EXERCISE_GUIDE_CATALOG.length})
          </button>

          {MUSCLE_GROUPS.map((group) => {
            const active = selectedGroup === group.id;
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setSelectedGroup(group.id)}
                className={`min-h-[38px] px-3.5 rounded-full text-[12px] font-bold whitespace-nowrap inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  active
                    ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)] shadow-xs"
                    : "bg-[var(--gym-tint)] text-[#3c4947]"
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {group.icon}
                </span>
                <span>{group.label[locale]}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Exercise Count & Cards List */}
      <div className="flex items-center justify-between px-1">
        <span className="text-[12px] font-bold uppercase tracking-wider text-[#6c7a77]">
          {t.workoutCount(filtered.length)}
        </span>
      </div>

      {filtered.length === 0 ? (
        <section className="bg-white rounded-2xl border border-[#e3eae7] p-8 text-center">
          <p className="text-[14px] font-semibold text-[#6c7a77]">
            {t.workoutNoMatches}
          </p>
        </section>
      ) : (
        <div className="flex flex-col gap-3">
          {filtered.map((exercise) => {
            const groupMeta = MUSCLE_GROUPS.find(
              (g) => g.id === exercise.muscleGroup,
            );
            return (
              <button
                key={exercise.id}
                type="button"
                onClick={() => setActiveExercise(exercise)}
                className="w-full text-left bg-white rounded-2xl border border-[#e3eae7] hover:border-[var(--gym-border)] shadow-xs p-3.5 flex items-center gap-3.5 transition-colors cursor-pointer"
              >
                <ExerciseGuideArtwork
                  exercise={exercise}
                  locale={locale}
                  mode="thumbnail"
                />

                <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[15px] font-extrabold text-[#161d1c] truncate">
                      {exercise.name[locale]}
                    </h3>
                    <span className="material-symbols-outlined text-[18px] text-[#6c7a77] shrink-0">
                      chevron_right
                    </span>
                  </div>

                  {/* Prominent Machine / Equipment Badge */}
                  <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[var(--gym-primary)] text-[11px] font-bold w-fit max-w-full">
                    <span className="material-symbols-outlined text-[13px] shrink-0">
                      precision_manufacturing
                    </span>
                    <span className="truncate">
                      {exercise.machineLabel[locale]}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-[11px] font-semibold text-[#6c7a77]">
                    <span>{groupMeta?.label[locale]}</span>
                    <span>•</span>
                    <span>
                      {exercise.difficulty === "beginner"
                        ? t.workoutBeginner
                        : t.workoutIntermediate}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Full-Screen Exercise Detail Modal */}
      {activeExercise ? (
        <div
          className="fixed inset-0 z-50 bg-[var(--gym-bg)] overflow-y-auto px-4 py-6"
          role="dialog"
          aria-modal="true"
          aria-label={activeExercise.name[locale]}
        >
          <div className="w-full max-w-md mx-auto flex flex-col gap-4 pb-10">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveExercise(null)}
                className="min-h-[42px] px-3 rounded-xl bg-white border border-[#e3eae7] text-[#161d1c] text-[13px] font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  arrow_back
                </span>
                <span>{t.back}</span>
              </button>
              <span className="px-2.5 py-1 rounded-full bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[var(--gym-primary)] text-[11px] font-extrabold uppercase tracking-wider">
                {activeExercise.difficulty === "beginner"
                  ? t.workoutBeginner
                  : t.workoutIntermediate}
              </span>
            </div>

            <div className="bg-white rounded-2xl border border-[#e3eae7] shadow-xs p-5 flex flex-col gap-4">
              <div>
                <h2 className="text-[20px] font-extrabold text-[#161d1c] leading-tight">
                  {activeExercise.name[locale]}
                </h2>
                <div className="mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[var(--gym-tint)] border border-[var(--gym-border)] text-[var(--gym-primary)] text-[12px] font-extrabold">
                  <span className="material-symbols-outlined text-[16px]">
                    precision_manufacturing
                  </span>
                  <span>{activeExercise.machineLabel[locale]}</span>
                </div>
              </div>

              <ExerciseGuideArtwork
                exercise={activeExercise}
                locale={locale}
                mode="detail"
              />

              <div className="rounded-xl bg-[var(--gym-tint)] px-3.5 py-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                  {t.workoutTargetMuscles}
                </span>
                <span className="text-[13px] font-extrabold text-[#161d1c] text-right">
                  {activeExercise.targetMuscles[locale]}
                </span>
              </div>

              {/* 3 Numbered Form Cues */}
              <div className="flex flex-col gap-2.5">
                <h3 className="text-[13px] font-extrabold uppercase tracking-wider text-[#161d1c]">
                  {t.workoutFormCues}
                </h3>
                <ol className="flex flex-col gap-2.5">
                  {activeExercise.cues.map((cue, idx) => (
                    <li
                      key={idx}
                      className="flex items-start gap-3 text-[13px] text-[#3c4947] leading-relaxed"
                    >
                      <span className="w-6 h-6 rounded-full bg-[var(--gym-primary)] text-[var(--gym-on-primary)] text-[12px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span>{cue[locale]}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Common Mistake to Avoid */}
              <div className="rounded-2xl bg-[#FEF3C7] border border-[#FCD34D] p-4 flex items-start gap-2.5">
                <span className="material-symbols-outlined text-[20px] text-[#B45309] shrink-0 mt-0.5">
                  warning
                </span>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#92400E]">
                    {t.workoutCommonMistake}
                  </span>
                  <p className="text-[13px] font-semibold text-[#78350F] leading-snug">
                    {activeExercise.commonMistake[locale]}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
