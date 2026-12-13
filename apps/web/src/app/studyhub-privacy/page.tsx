import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — StudyHub Access",
  description:
    "Privacy Policy for the StudyHub Access desk pass and study-space check-in application.",
  robots: { index: false, follow: false },
};

export default function StudyHubPrivacyPage() {
  return (
    <main className="min-h-screen bg-[#fbf9f9] text-[#1b1c1c] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-6 sm:p-10 flex flex-col gap-6">
        <header className="border-b border-[#e3e2e2] pb-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63] mb-1">
            StudyHub Access &bull; Legal
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-[13px] text-[#6c7a77] mt-1">
            Effective Date: December 13, 2026
          </p>
        </header>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            1. Overview
          </h2>
          <p>
            StudyHub Access provides desk-pass management and front-desk QR
            verification tools for private study spaces and co-working labs.
            This policy explains what operational data is processed, how device
            permissions are used, and how users can request account or data
            deletion.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            2. Camera Permission (On-Device QR Scanning Only)
          </h2>
          <p>
            The StudyHub Access Android app requests{" "}
            <code className="px-1.5 py-0.5 rounded bg-[#f5f3f3] text-[13px]">
              CAMERA
            </code>{" "}
            permission strictly to scan pass-holder QR access codes on-device in
            real time. Camera frames are processed locally and are never
            recorded, saved as photos or video, or uploaded to external servers.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            3. Account &amp; Study-Space Operational Data
          </h2>
          <p>
            To manage study-space access and verify active desk passes, StudyHub
            Access stores the following operational records encrypted in transit
            over HTTPS/TLS:
          </p>
          <ul className="list-disc pl-6 flex flex-col gap-1.5">
            <li>
              <strong>Staff &amp; Administrator Accounts:</strong> Full name,
              phone number used for SMS OTP sign-in, assigned study-space role,
              and authentication session tokens.
            </li>
            <li>
              <strong>Pass-Holder Records:</strong> Full name, phone number,
              unique pass code, optional pass-holder profile photo, 30-day or
              90-day desk pass validity dates, off-app payment method records
              (cash, mobile money, or bank transfer), and entry
              timestamps/outcomes.
            </li>
          </ul>
          <p>
            StudyHub Access caches the active study space&apos;s pass-holder
            directory in a local on-device SQLite database so desk receptionists
            can verify QR passes offline and automatically sync queued entries
            once connectivity returns.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            4. No Third-Party Advertising or Cross-App Tracking
          </h2>
          <p>
            StudyHub Access contains{" "}
            <strong>zero third-party advertising SDKs</strong>, data brokers, or
            cross-app behavioral tracking SDKs. Operational data is never sold
            or shared with third-party marketers.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            5. Account &amp; Data Deletion Requests
          </h2>
          <p>
            Pass holders and staff may request deletion of their account and
            personal data at any time:
          </p>
          <ul className="list-disc pl-6 flex flex-col gap-1.5">
            <li>
              <strong>Pass Holders:</strong> Ask your study space&apos;s front
              desk or administrator to deactivate and anonymize your pass-holder
              profile. Once no active desk pass remains (or upon administrator
              approval), your login is unlinked and your personal details and
              photo are removed.
            </li>
            <li>
              <strong>Desk Staff &amp; Administrators:</strong> Space
              administrators can deactivate staff accounts immediately, revoking
              access and active sessions. For full account deletion, email{" "}
              <a
                href="mailto:support@studyhubaccess.app"
                className="text-[#006a63] font-semibold underline"
              >
                support@studyhubaccess.app
              </a>{" "}
              with your registered phone number and study-space name.
            </li>
          </ul>
        </section>

        <footer className="border-t border-[#e3e2e2] pt-5 flex items-center justify-between text-[13px] text-[#6c7a77]">
          <span>StudyHub Access</span>
          <Link
            href="/studyhub-terms"
            className="text-[#006a63] font-semibold underline"
          >
            Terms of Service
          </Link>
        </footer>
      </div>
    </main>
  );
}
