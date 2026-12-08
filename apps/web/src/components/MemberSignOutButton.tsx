"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export function MemberSignOutButton({
  className = "",
}: {
  className?: string;
}) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      const supabase = createClient();
      await supabase.auth.signOut();
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void handleSignOut()}
      disabled={signingOut}
      className={
        className ||
        "h-10 px-4 rounded-xl bg-[#e9efed] hover:bg-[#dde4e2] text-[#161d1c] text-[13px] font-bold transition-colors disabled:opacity-50"
      }
    >
      {signingOut ? "Signing out..." : "Sign Out"}
    </button>
  );
}
