"use client";

import { useEffect, useState } from "react";
import {
  getExerciseImageSrc,
  MUSCLE_GROUPS,
  type ExerciseGuideItem,
} from "@gympass/shared";
import { MEMBER_STRINGS, type MemberLocale } from "@/lib/member-i18n";

type PanelFocus = "all" | "start" | "finish";

interface ExerciseGuideArtworkProps {
  exercise: ExerciseGuideItem;
  locale: MemberLocale;
  mode: "thumbnail" | "detail";
}

export function ExerciseGuideArtwork({
  exercise,
  locale,
  mode,
}: ExerciseGuideArtworkProps) {
  const t = MEMBER_STRINGS[locale];
  const src = getExerciseImageSrc(exercise.id);

  const [hasError, setHasError] = useState(false);
  const [focus, setFocus] = useState<PanelFocus>("all");
  const [playing, setPlaying] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Reset image error & viewer state whenever exercise changes
  useEffect(() => {
    setHasError(false);
    setFocus("all");
    setPlaying(false);
  }, [exercise.id]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) =>
      setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!playing || prefersReducedMotion || hasError || mode !== "detail") {
      return;
    }
    setFocus((prev) => (prev === "start" ? "finish" : "start"));
    const timer = window.setInterval(() => {
      setFocus((prev) => (prev === "start" ? "finish" : "start"));
    }, 1800);
    return () => window.clearInterval(timer);
  }, [hasError, mode, playing, prefersReducedMotion]);

  const groupMeta = MUSCLE_GROUPS.find((g) => g.id === exercise.muscleGroup);
  const groupIcon = groupMeta?.icon ?? "fitness_center";

  // ── THUMBNAIL MODE ────────────────────────────────────────────────────────
  if (mode === "thumbnail") {
    if (hasError) {
      return (
        <div
          aria-hidden="true"
          className="w-16 h-16 rounded-2xl bg-[var(--gym-tint)] border border-[var(--gym-border)] flex flex-col items-center justify-center gap-0.5 shrink-0 px-1"
        >
          <span className="material-symbols-outlined text-[22px] text-[var(--gym-primary)]">
            {groupIcon}
          </span>
          <span className="text-[9px] font-extrabold tracking-tight text-[var(--gym-primary)]">
            1 → 2
          </span>
        </div>
      );
    }

    return (
      <div className="w-16 h-16 rounded-2xl bg-[var(--gym-tint)] border border-[var(--gym-border)] overflow-hidden shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={exercise.name[locale]}
          loading="lazy"
          decoding="async"
          onError={() => setHasError(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  // ── DETAIL MODE: BUILT-IN FALLBACK CARD ───────────────────────────────────
  if (hasError) {
    return (
      <div className="rounded-2xl bg-[var(--gym-tint)] border border-[var(--gym-border)] p-4 flex flex-col gap-3">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="rounded-xl bg-white/90 border border-[var(--gym-border)] p-3 flex flex-col items-center justify-center gap-1.5 min-h-[104px]">
            <span className="px-2 py-0.5 rounded-full bg-[var(--gym-tint)] text-[var(--gym-primary)] text-[10px] font-extrabold uppercase tracking-wider">
              {t.workoutStepStart}
            </span>
            <span className="material-symbols-outlined text-[30px] text-[var(--gym-primary)]">
              {groupIcon}
            </span>
            <span className="text-[11px] font-semibold text-[#3c4947] text-center">
              {t.workoutSetupPosition}
            </span>
          </div>

          <div className="w-7 h-7 rounded-full bg-[var(--gym-primary)] text-[var(--gym-on-primary)] flex items-center justify-center shrink-0 shadow-xs">
            <span className="material-symbols-outlined text-[16px]">
              arrow_forward
            </span>
          </div>

          <div className="rounded-xl bg-white/90 border border-[var(--gym-border)] p-3 flex flex-col items-center justify-center gap-1.5 min-h-[104px]">
            <span className="px-2 py-0.5 rounded-full bg-[var(--gym-primary)] text-[var(--gym-on-primary)] text-[10px] font-extrabold uppercase tracking-wider">
              {t.workoutStepFinish}
            </span>
            <span className="material-symbols-outlined text-[30px] text-[var(--gym-primary)]">
              check_circle
            </span>
            <span className="text-[11px] font-semibold text-[#3c4947] text-center">
              {t.workoutPeakContraction}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--gym-primary)] text-[var(--gym-on-primary)] text-[11px] font-bold">
            <span className="material-symbols-outlined text-[14px]">
              my_location
            </span>
            <span>{exercise.targetMuscles[locale]}</span>
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-[var(--gym-border)] text-[#161d1c] text-[11px] font-bold">
            <span className="material-symbols-outlined text-[14px] text-[var(--gym-primary)]">
              precision_manufacturing
            </span>
            <span>{exercise.machineLabel[locale]}</span>
          </span>
        </div>
      </div>
    );
  }

  // ── DETAIL MODE: 2-PANEL .WEBP ILLUSTRATION + INTERACTIVE CONTROLS ────────
  const imageTransformClass =
    focus === "start"
      ? "w-[200%] max-w-none translate-x-0"
      : focus === "finish"
        ? "w-[200%] max-w-none -translate-x-1/2"
        : "w-full translate-x-0";

  return (
    <div className="rounded-2xl bg-[var(--gym-tint)] border border-[var(--gym-border)] p-3 flex flex-col gap-3">
      <div className="relative rounded-xl bg-white border border-[var(--gym-border)] overflow-hidden aspect-[16/10]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={exercise.name[locale]}
          decoding="async"
          onError={() => setHasError(true)}
          className={`h-full object-cover transition-transform duration-300 ${imageTransformClass}`}
        />
        {focus !== "all" ? (
          <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-[var(--gym-primary)] text-[var(--gym-on-primary)] text-[11px] font-extrabold uppercase tracking-wider shadow-xs">
            {focus === "start" ? t.workoutStepStart : t.workoutStepFinish}
          </span>
        ) : null}
      </div>

      {/* All / 1. Start / 2. Finish + Play / Pause Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl bg-white border border-[var(--gym-border)] p-1 gap-1">
          {(
            [
              { key: "all", label: t.workoutViewAll },
              { key: "start", label: t.workoutStepStart },
              { key: "finish", label: t.workoutStepFinish },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setPlaying(false);
                setFocus(item.key);
              }}
              className={`h-8 px-2.5 rounded-lg text-[11px] font-bold transition-all active:scale-[0.98] touch-manipulation cursor-pointer ${
                focus === item.key
                  ? "bg-[var(--gym-primary)] text-[var(--gym-on-primary)]"
                  : "text-[#3c4947] hover:text-[#161d1c]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {!prefersReducedMotion ? (
          <button
            type="button"
            onClick={() => setPlaying((prev) => !prev)}
            className="h-9 px-3 rounded-xl bg-white border border-[var(--gym-border)] text-[var(--gym-primary)] text-[11px] font-extrabold inline-flex items-center gap-1 transition-transform active:scale-[0.98] touch-manipulation cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">
              {playing ? "pause" : "play_arrow"}
            </span>
            <span>{playing ? t.workoutPause : t.workoutPlay}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
