import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms & Conditions — GymPass",
  description:
    "Terms & Conditions for GymPass and the GymPass Scanner application.",
};

export default function TermsPage() {
  return (
    <main className="min-h-screen bg-[#fbf9f9] text-[#1b1c1c] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-6 sm:p-10 flex flex-col gap-6">
        <header className="border-b border-[#e3e2e2] pb-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63] mb-1">
            GymPass &bull; Legal
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight">
            Terms &amp; Conditions
          </h1>
          <p className="text-[13px] text-[#6c7a77] mt-1">
            Effective Date: December 7, 2026
          </p>
        </header>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            1. Authorized Staff &amp; Owner Access
          </h2>
          <p>
            The GymPass web dashboard and GymPass Scanner app are intended
            solely for authorized gym owners and front-desk staff registered by
            their gym. Staff must keep their phone OTP login credentials
            confidential and only access member records for their assigned gym.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            2. Accuracy of Check-In &amp; Payment Records
          </h2>
          <p>
            GymPass records check-ins, manual overrides, voids, and off-app
            membership payments (cash, mobile money, or bank transfer) received
            at the front desk. Staff and owners are responsible for verifying
            received payments and providing accurate reasons when overriding
            expired entries or voiding records. GymPass does not process
            in-app payments.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            3. Service Terms &amp; Offline Sync
          </h2>
          <p>
            GymPass Scanner supports offline check-in evaluation against the
            last synced local cache. Queued offline check-ins are validated
            authoritatively by the server once connectivity returns. Gym owners
            are responsible for ensuring staff devices sync regularly.
          </p>
        </section>

        <footer className="border-t border-[#e3e2e2] pt-5 flex items-center justify-between text-[13px] text-[#6c7a77]">
          <span>GymPass</span>
          <Link
            href="/privacy"
            className="text-[#006a63] font-semibold underline"
          >
            Privacy Policy
          </Link>
        </footer>
      </div>
    </main>
  );
}
