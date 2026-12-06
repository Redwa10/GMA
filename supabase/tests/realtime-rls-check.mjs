import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY =
  process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    "Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY",
  );
  process.exit(1);
}

const GYM_A_ID = "11111111-1111-4111-8111-111111111100";
const GYM_B_ID = "22222222-2222-4222-8222-222222222200";
const STAFF_A_PHONE = "+251911000102";
const MEMBER_A_ID = "11111111-1111-4111-8111-111111120001";
const MEMBER_B_ID = "22222222-2222-4222-8222-222222220001";

const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// Generate a short-lived OTP session for Staff A without modifying seed data
const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
  type: "magiclink",
  email: "realtime-verify-staff-a@gympass.invalid",
});
void linkData;
void linkErr;

// Authenticate Staff A using signInWithOtp? Instead, mint a session via admin update/OTP or test token:
// Verify via anon client with Staff A's phone OTP if test OTP is enabled, or signInWithPassword if configured.
const clientA = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const { error: otpErr } = await clientA.auth.signInWithOtp({
  phone: STAFF_A_PHONE,
});
if (otpErr) {
  console.error("Failed to initiate Staff A OTP:", otpErr.message);
  process.exit(1);
}

const { data: verifyData, error: verifyErr } = await clientA.auth.verifyOtp({
  phone: STAFF_A_PHONE,
  token: "123456",
  type: "sms",
});
if (verifyErr || !verifyData.session) {
  console.error(
    "Failed to verify Staff A test OTP (ensure test OTP 123456 is configured for +251911000102):",
    verifyErr?.message,
  );
  process.exit(1);
}

await clientA.realtime.setAuth(verifyData.session.access_token);

const received = [];
const channel = clientA
  .channel("rls-realtime-isolation-check")
  .on(
    "postgres_changes",
    { event: "INSERT", schema: "public", table: "check_ins" },
    (payload) => {
      received.push(payload.new);
    },
  );

await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error("Realtime subscribe timeout")), 10000);
  channel.subscribe((status) => {
    if (status === "SUBSCRIBED") {
      clearTimeout(timer);
      resolve(undefined);
    }
  });
});

const gymBCheckInId = crypto.randomUUID();
const gymACheckInId = crypto.randomUUID();

try {
  // Insert Gym B check-in (Staff A must NOT receive this)
  const { error: insBErr } = await admin.from("check_ins").insert({
    id: gymBCheckInId,
    gym_id: GYM_B_ID,
    member_id: MEMBER_B_ID,
    checked_in_at: new Date().toISOString(),
    source: "manual",
    outcome: "admitted",
    status_at_scan: "active",
    days_left_at_scan: 10,
  });
  if (insBErr) throw insBErr;

  // Insert Gym A check-in (Staff A MUST receive this)
  const { error: insAErr } = await admin.from("check_ins").insert({
    id: gymACheckInId,
    gym_id: GYM_A_ID,
    member_id: MEMBER_A_ID,
    checked_in_at: new Date().toISOString(),
    source: "manual",
    outcome: "admitted",
    status_at_scan: "active",
    days_left_at_scan: 10,
  });
  if (insAErr) throw insAErr;

  await new Promise((r) => setTimeout(r, 2500));

  const sawGymB = received.some((r) => r.id === gymBCheckInId);
  const sawGymA = received.some((r) => r.id === gymACheckInId);

  if (sawGymB) {
    throw new Error("RLS VIOLATION: Staff A received Gym B Realtime check_in!");
  }
  if (!sawGymA) {
    throw new Error("Staff A did not receive Gym A Realtime check_in!");
  }

  console.log("PASS: Realtime RLS isolated Gym B and delivered Gym A check_in.");
} finally {
  await admin.from("check_ins").delete().in("id", [gymACheckInId, gymBCheckInId]);
  await clientA.removeChannel(channel);
  await clientA.auth.signOut();
}
