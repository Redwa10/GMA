import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Gym Not Found — GymLink",
  robots: { index: false, follow: false },
};

export default function MemberGymNotFound() {
  return (
    <main className="min-h-screen bg-[#f4fbf8] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto bg-white rounded-2xl shadow-[0_1px_6px_rgba(15,23,42,0.08)] p-6 sm:p-8 flex flex-col gap-4 text-center">
        <div className="w-12 h-12 rounded-xl bg-[#eff5f3] text-[#3c4947] flex items-center justify-center mx-auto">
          <span className="material-symbols-outlined text-[24px]">
            search_off
          </span>
        </div>
        <h1 className="text-[22px] font-extrabold text-[#161d1c]">
          Gym not found
        </h1>
        <p className="text-[14px] text-[#3c4947]">
          We couldn&apos;t find a gym at this link. Check the web address or
          sign in to view your registered gyms.
        </p>
        <Link
          href="/m"
          className="h-11 rounded-xl bg-[#006a63] text-white font-bold text-[14px] flex items-center justify-center"
        >
          Go to Member Sign In
        </Link>
      </div>
    </main>
  );
}
