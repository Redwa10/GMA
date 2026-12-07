import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy — GymPass",
  description:
    "Privacy Policy for GymPass and the GymPass Scanner Android application.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#fbf9f9] text-[#1b1c1c] py-12 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto bg-white rounded-2xl shadow-[0_1px_4px_rgba(15,23,42,0.06)] p-6 sm:p-10 flex flex-col gap-6">
        <header className="border-b border-[#e3e2e2] pb-5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#006a63] mb-1">
            GymPass &bull; Legal
          </p>
          <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-[13px] text-[#6c7a77] mt-1">
            Effective Date: December 7, 2026
          </p>
        </header>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            1. Overview
          </h2>
          <p>
            GymPass provides membership management and front-desk check-in tools
            for local gyms in Ethiopia, including the GymPass web dashboard and
            the GymPass Scanner Android application. This policy explains what
            data is processed, how permissions are used, and how users can
            request data deletion.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            2. Camera Permission (On-Device QR Scanning Only)
          </h2>
          <p>
            The GymPass Scanner app requests Android{" "}
            <code className="px-1.5 py-0.5 rounded bg-[#f5f3f3] text-[13px]">
              CAMERA
            </code>{" "}
            permission strictly to read member QR check-in codes on-device in
            real time. Camera frames are processed locally on the device and are
            never recorded, stored as video or images, or uploaded to external
            servers.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            3. Account &amp; Gym Operational Data
          </h2>
          <p>
            To operate gym check-ins and membership tracking, GymPass processes
            and stores the following operational records in Supabase, encrypted
            in transit over HTTPS/TLS:
          </p>
          <ul className="list-disc pl-6 flex flex-col gap-1.5">
            <li>
              <strong>Staff &amp; Owner Accounts:</strong> Full name, Ethiopian
              phone number for OTP sign-in, assigned gym role, and active
              authentication session tokens.
            </li>
            <li>
              <strong>Member Records:</strong> Full name, Ethiopian phone
              number, unique member code, member-uploaded profile photo (when
              provided by the member), membership plan and subscription dates,
              off-app payment method records (cash, mobile money, or bank
              transfer), and check-in timestamps/outcomes.
            </li>
          </ul>
          <p>
            GymPass Scanner caches the active gym&apos;s member list locally in
            an on-device SQLite database so front-desk staff can verify
            check-ins offline and sync queued check-ins once connectivity
            returns.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            4. No Third-Party Advertising or Cross-App Tracking
          </h2>
          <p>
            GymPass contains <strong>zero third-party advertising SDKs</strong>,
            data brokers, or cross-app behavioral tracking SDKs. Operational
            data is never sold or shared with third-party marketers.
          </p>
        </section>

        <section className="flex flex-col gap-2 text-[15px] leading-relaxed text-[#3c4947]">
          <h2 className="text-[18px] font-bold text-[#1b1c1c]">
            5. Account &amp; Data Deletion Requests
          </h2>
          <p>
            Because GymPass supports authenticated accounts, users may request
            deletion of their account and personal data as follows:
          </p>
          <ul className="list-disc pl-6 flex flex-col gap-1.5">
            <li>
              <strong>Gym Members:</strong> Ask your gym&apos;s front desk or
              owner to deactivate and anonymize your member profile, or submit a
              deletion request directly inside the GymPass Member App account
              settings. Once no active membership remains (or upon owner
              approval), your login is unlinked and your personal details and
              profile photo are anonymized/removed.
            </li>
            <li>
              <strong>Gym Staff &amp; Owners:</strong> Gym owners can
              deactivate staff accounts immediately from the Staff Directory in
              the GymPass web dashboard, which revokes access and active
              sessions. To request full deletion of a gym owner or staff auth
              account, contact your gym administrator or GymPass support at{" "}
              <a
                href="mailto:support@gympass.et"
                className="text-[#006a63] font-semibold underline"
              >
                support@gympass.et
              </a>{" "}
              with your registered phone number and gym name.
            </li>
          </ul>
        </section>

        <footer className="border-t border-[#e3e2e2] pt-5 flex items-center justify-between text-[13px] text-[#6c7a77]">
          <span>GymPass</span>
          <Link href="/terms" className="text-[#006a63] font-semibold underline">
            Terms &amp; Conditions
          </Link>
        </footer>
      </div>
    </main>
  );
}
