"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { QRCodeCanvas } from "qrcode.react";
import type { MemberAccessStatus } from "@gympass/shared";
import { formatEthiopianDate, getInitials } from "@/lib/ethiopian-format";
import type { WeeklyStreakSummary } from "@/lib/member-streak";
import { MemberSignOutButton } from "@/components/MemberSignOutButton";

interface MemberHomeClientProps {
  gym: {
    name: string;
    slug: string;
    logo_url: string | null;
    opening_hours: string | null;
    support_phone: string | null;
  };
  member: {
    id: string;
    full_name: string;
    member_code: string;
    photo_url: string | null;
  };
  membership: {
    plan_name: string | null;
    effective_end_date: string | null;
    status: MemberAccessStatus;
    days_left: number | null;
    is_last_day: boolean;
  };
  streak: WeeklyStreakSummary;
  totalGyms: number;
}

export function MemberHomeClient({
  gym,
  member,
  membership,
  streak,
  totalGyms,
}: MemberHomeClientProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const qrWrapRef = useRef<HTMLDivElement | null>(null);

  const badge =
    membership.status === "active"
      ? {
          bg: "bg-[#DCFCE7] border-[#86EFAC]",
          dot: "bg-[#16A34A]",
          text: "text-[#16A34A]",
          label:
            membership.days_left !== null
              ? `Active · ${membership.days_left} days left`
              : "Active",
        }
      : membership.status === "expiring" || membership.status === "grace"
        ? {
            bg: "bg-[#FEF3C7] border-[#FCD34D]",
            dot: "bg-[#D97706]",
            text: "text-[#B45309]",
            label: membership.is_last_day
              ? "Last day"
              : `${membership.days_left ?? 0} days left`,
          }
        : {
            bg: "bg-[#FEE2E2] border-[#FCA5A5]",
            dot: "bg-[#DC2626]",
            text: "text-[#DC2626]",
            label:
              membership.days_left !== null
                ? `Expired ${Math.abs(membership.days_left)}d ago`
                : "Expired",
          };

  const showRenewPrompt =
    membership.status === "expiring" ||
    membership.status === "grace" ||
    membership.status === "expired";

  const progressPct = Math.min(
    100,
    Math.round((streak.visitsThisWeek / streak.weeklyGoal) * 100),
  );

  function handleSaveQrToPhotos() {
    const sourceCanvas = qrWrapRef.current?.querySelector("canvas");
    if (!sourceCanvas) return;

    const out = document.createElement("canvas");
    out.width = 720;
    out.height = 900;
    const ctx = out.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);

    ctx.fillStyle = "#006a63";
    ctx.fillRect(0, 0, out.width, 128);

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 34px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(gym.name, out.width / 2, 76);

    ctx.drawImage(sourceCanvas, 160, 190, 400, 400);

    ctx.fillStyle = "#161d1c";
    ctx.font = "bold 36px Inter, system-ui, sans-serif";
    ctx.fillText(member.full_name, out.width / 2, 665);

    ctx.fillStyle = "#006a63";
    ctx.font = "bold 42px monospace";
    ctx.fillText(member.member_code, out.width / 2, 730);

    ctx.fillStyle = "#6c7a77";
    ctx.font = "22px Inter, system-ui, sans-serif";
    ctx.fillText("Show this QR pass at the gym front desk", out.width / 2, 815);

    const link = document.createElement("a");
    link.download = `gymlink-pass-${member.member_code}.png`;
    link.href = out.toDataURL("image/png");
    link.click();
  }

  return (
    <main className="min-h-screen bg-[#f4fbf8] px-4 py-6 pb-14">
      <div className="w-full max-w-md mx-auto flex flex-col gap-5">
        {/* Top Gym Header */}
        <header className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {gym.logo_url ? (
              <img
                src={gym.logo_url}
                alt={gym.name}
                className="w-11 h-11 rounded-xl object-cover bg-[#eff5f3] shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#006a63] text-white flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[22px]">
                  fitness_center
                </span>
              </div>
            )}
            <div className="min-w-0">
              <h1 className="text-[18px] font-extrabold text-[#161d1c] truncate leading-tight">
                {gym.name}
              </h1>
              {gym.opening_hours ? (
                <p className="text-[12px] text-[#6c7a77] truncate mt-0.5">
                  {gym.opening_hours}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {totalGyms > 1 ? (
              <Link
                href="/m"
                className="min-h-[40px] px-3 rounded-xl bg-[#eff5f3] hover:bg-[#e3eae7] text-[#006a63] text-[12px] font-bold inline-flex items-center gap-1"
              >
                <span className="material-symbols-outlined text-[16px]">
                  swap_horiz
                </span>
                <span>Switch</span>
              </Link>
            ) : null}
            <MemberSignOutButton />
          </div>
        </header>

        {/* Membership Pass Card */}
        <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_2px_8px_rgba(15,23,42,0.06)] p-5 flex flex-col gap-4">
          <div className="flex items-center gap-3.5">
            {member.photo_url ? (
              <img
                src={member.photo_url}
                alt={member.full_name}
                className="w-16 h-16 rounded-2xl object-cover border border-[#bbcac7] shrink-0 bg-[#eff5f3]"
              />
            ) : (
              <div className="w-16 h-16 rounded-2xl bg-[#72f7ea] text-[#00201d] font-extrabold text-[20px] flex items-center justify-center shrink-0">
                {getInitials(member.full_name)}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-extrabold text-[#161d1c] truncate">
                {member.full_name}
              </h2>
              <p className="text-[13px] font-mono font-bold text-[#3c4947]">
                {member.member_code}
              </p>
              <div
                className={`mt-1.5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${badge.bg} ${badge.text}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                <span>{badge.label}</span>
              </div>
            </div>
          </div>

          <div className="border-t border-dashed border-[#bbcac7] pt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-[#eff5f3] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                Current Plan
              </p>
              <p className="text-[15px] font-bold text-[#161d1c] mt-0.5 truncate">
                {membership.plan_name ?? "No active plan"}
              </p>
            </div>
            <div className="rounded-xl bg-[#eff5f3] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                Valid Until
              </p>
              <p className="text-[14px] font-bold text-[#161d1c] mt-0.5">
                {membership.effective_end_date
                  ? formatEthiopianDate(membership.effective_end_date)
                  : "—"}
              </p>
              {membership.effective_end_date ? (
                <p className="text-[11px] text-[#6c7a77]">
                  {membership.effective_end_date}
                </p>
              ) : null}
            </div>
          </div>

          {showRenewPrompt ? (
            <div className="rounded-xl bg-[#FEF3C7] border border-[#FCD34D] px-4 py-3 text-[13px] font-semibold text-[#B45309] flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">
                info
              </span>
              <span>Renew at the front desk</span>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="min-h-[52px] w-full rounded-2xl bg-[#09b4a8] hover:bg-[#006a63] text-white font-bold text-[16px] shadow-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <span className="material-symbols-outlined text-[22px]">
              qr_code_2
            </span>
            <span>Show check-in code</span>
          </button>
        </section>

        {/* Weekly Streak Card */}
        <section className="bg-white rounded-2xl border border-[#e3eae7] shadow-[0_1px_4px_rgba(15,23,42,0.05)] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#6c7a77]">
                Weekly Goal (Mon–Sun)
              </p>
              <p className="text-[20px] font-extrabold text-[#161d1c]">
                {streak.visitsThisWeek} / {streak.weeklyGoal} visits
              </p>
            </div>
            <div className="px-3 py-1.5 rounded-full bg-[#eff5f3] text-[#006a63] text-[12px] font-extrabold inline-flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px]">
                local_fire_department
              </span>
              <span>
                {streak.consecutiveWeeks} wk
                {streak.consecutiveWeeks === 1 ? "" : "s"}
              </span>
            </div>
          </div>

          <div className="h-3 rounded-full bg-[#e9efed] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#09b4a8] transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <p className="text-[12px] text-[#6c7a77]">
            {streak.goalMetThisWeek
              ? "Weekly goal reached!"
              : `${streak.weeklyGoal - streak.visitsThisWeek} more visit${
                  streak.weeklyGoal - streak.visitsThisWeek === 1 ? "" : "s"
                } to reach your weekly goal.`}
          </p>
        </section>

        {gym.support_phone ? (
          <p className="text-center text-[12px] text-[#6c7a77]">
            Front desk support:{" "}
            <span className="font-mono font-semibold text-[#3c4947]">
              {gym.support_phone}
            </span>
          </p>
        ) : null}
      </div>

      {/* High-Contrast QR Pass Overlay */}
      {qrOpen ? (
        <div
          className="fixed inset-0 z-50 bg-[#161d1c]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Check-in QR Code"
        >
          <div className="w-full max-w-sm bg-white rounded-3xl p-6 flex flex-col items-center gap-4 shadow-2xl">
            <div className="w-full flex items-center justify-between">
              <span className="text-[12px] font-bold uppercase tracking-wider text-[#006a63]">
                {gym.name}
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="w-10 h-10 rounded-full bg-[#eff5f3] hover:bg-[#e3eae7] flex items-center justify-center text-[#161d1c]"
                aria-label="Close QR code"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>

            <div
              ref={qrWrapRef}
              className="p-5 rounded-3xl bg-[#f4fbf8] border border-[#bbcac7]"
            >
              <div className="p-4 rounded-2xl bg-white">
                <QRCodeCanvas
                  value={member.member_code}
                  size={220}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  level="H"
                />
              </div>
            </div>

            <div className="text-center">
              <p className="text-[20px] font-extrabold text-[#161d1c]">
                {member.full_name}
              </p>
              <p className="text-[18px] font-mono font-extrabold text-[#006a63] tracking-wider">
                {member.member_code}
              </p>
            </div>

            <button
              type="button"
              onClick={handleSaveQrToPhotos}
              className="min-h-[48px] w-full rounded-2xl bg-[#006a63] hover:bg-[#00504a] text-white font-bold text-[15px] inline-flex items-center justify-center gap-2 transition-colors"
            >
              <span className="material-symbols-outlined text-[20px]">
                download
              </span>
              <span>Save to Photos</span>
            </button>
          </div>
        </div>
      ) : null}
    </main>
  );
}
