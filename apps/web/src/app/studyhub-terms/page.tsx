import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of Service — StudyHub Access",
  description:
    "Terms of Service for the StudyHub Access desk pass and study-space check-in application.",
  robots: { index: false, follow: false },
};

export default function StudyHubTermsPage() {
  return (
    <main className="min-h-screen bg-[#fbf9f9] text-[#1b1c1c] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-6 sm:p-10 flex flex-col gap-6">
        <header className="border-b border-[#e3e2e2] pb-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63] mb-1">
            StudyHub Access &bull; Legal
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight">
            Terms of Service
          </h1>
          <p className="text-[13px] text-[#6c7a77] mt-1">
            Effective Date: December 13, 2026
          </p>
        </header>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            1. Authorized Staff &amp; Receptionist Access
          </h2>
          <p>
            StudyHub Access is intended solely for authorized study-space
            administrators and desk receptionists registered by their study
            space or co-working lab. Staff must keep their phone OTP sign-in
            credentials confidential and only access pass-holder records for
            their assigned study space.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            2. Issuing Desk Passes &amp; Entry Logs
          </h2>
          <p>
            StudyHub Access records QR pass scans, manual overrides, voids, and
            off-app desk pass payments (cash, mobile money, or bank transfer)
            collected at the front desk. Receptionists and administrators are
            responsible for verifying received payments and entering accurate
            reasons when overriding expired passes or voiding entries. StudyHub
            Access does not process in-app payments.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            3. Offline Verification &amp; Sync
          </h2>
          <p>
            StudyHub Access supports offline pass verification against the last
            synced local cache. Queued offline entries are validated
            authoritatively by the server once connectivity returns. Space
            administrators are responsible for ensuring desk devices sync
            regularly.
          </p>
        </section>

        <footer className="border-t border-[#e3e2e2] pt-5 flex items-center justify-between text-[13px] text-[#6c7a77]">
          <span>StudyHub Access</span>
          <Link
            href="/studyhub-privacy"
            className="text-[#006a63] font-semibold underline"
          >
            Privacy Policy
          </Link>
        </footer>
      </div>
    </main>
  );
}
