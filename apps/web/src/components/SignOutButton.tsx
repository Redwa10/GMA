"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { ACTIVE_GYM_COOKIE } from "@/lib/gym-types";

export function SignOutButton() {
  const router = useRouter();

  async function onSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    document.cookie = `${ACTIVE_GYM_COOKIE}=; path=/; max-age=0`;
    router.replace("/login");
    router.refresh();
  }

  return (
    <button
      type="button"
      onClick={onSignOut}
      className="w-full h-11 rounded-xl bg-surface-container-high hover:bg-surface-container-highest text-on-surface font-semibold text-[14px] transition-colors cursor-pointer"
    >
      Sign out
    </button>
  );
}
