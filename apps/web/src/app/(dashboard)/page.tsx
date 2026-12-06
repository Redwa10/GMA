import { getGymContext } from "@/lib/gym-context";

export default async function DashboardHomePage() {
  const { activeMembership, memberships } = await getGymContext();

  return (
    <div className="p-6 flex flex-col gap-6">
      <div className="bg-surface-container-lowest rounded-xl p-6 shadow-[0_1px_8px_rgba(0,0,0,0.04)] flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold uppercase tracking-wider">
            {activeMembership?.role}
          </span>
          <span className="text-[12px] text-on-surface-variant font-semibold">
            {activeMembership?.gym.slug}
          </span>
        </div>
        <h1 className="text-[24px] font-bold tracking-tight text-on-surface">
          {activeMembership?.gym.name}
        </h1>
        <p className="text-[14px] text-on-surface-variant">
          Authenticated via phone OTP ({activeMembership?.phone}). Active gym
          assignments: {memberships.length}.
        </p>
      </div>
    </div>
  );
}
