import { createClient } from "@supabase/supabase-js";

const [slug, gymName, ownerName, ownerPhone, billingRateArg, seedPlansArg] =
  process.argv.slice(2);

if (!slug || !gymName || !ownerName || !ownerPhone) {
  console.error(
    "Usage: node supabase/scripts/create-gym.mjs <slug> <gymName> <ownerName> <+251...> [billingRateBirr=100] [seedPlans=true]",
  );
  process.exit(1);
}

const supabaseUrl = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars.");
  process.exit(1);
}

const normalizedSlug = slug.trim().toLowerCase();
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(normalizedSlug)) {
  console.error("Slug must contain lowercase letters, digits, and hyphens only.");
  process.exit(1);
}

if (!/^\+251[79]\d{8}$/.test(ownerPhone.trim())) {
  console.error("Owner phone must match +2519XXXXXXXX or +2517XXXXXXXX.");
  process.exit(1);
}

const billingRate = billingRateArg ? Number(billingRateArg) : 100;
const seedPlans = seedPlansArg !== "false";

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: gym, error: gymErr } = await supabase
  .from("gyms")
  .insert({
    slug: normalizedSlug,
    name: gymName.trim(),
    billing_rate_birr: billingRate,
  })
  .select("id, slug, name, billing_rate_birr")
  .single();

if (gymErr) {
  console.error("Failed to create gym:", gymErr.message);
  process.exit(1);
}

const { data: staff, error: staffErr } = await supabase
  .from("gym_staff")
  .insert({
    gym_id: gym.id,
    full_name: ownerName.trim(),
    phone: ownerPhone.trim(),
    role: "owner",
    is_active: true,
  })
  .select("id, full_name, phone, user_id, role")
  .single();

if (staffErr) {
  console.error("Failed to create initial owner:", staffErr.message);
  process.exit(1);
}

let plansCreated = 0;
if (seedPlans) {
  const { error: plansErr } = await supabase.from("plans").insert([
    { gym_id: gym.id, name: "Monthly", duration_days: 30, price_birr: 1500, is_active: true },
    { gym_id: gym.id, name: "Quarterly (3 Months)", duration_days: 90, price_birr: 4200, is_active: true },
    { gym_id: gym.id, name: "Annual (12 Months)", duration_days: 365, price_birr: 15000, is_active: true },
  ]);
  if (plansErr) {
    console.error("Gym created, but failed to seed default plans:", plansErr.message);
    process.exit(1);
  }
  plansCreated = 3;
}

console.log("Created gym:", { gym, owner: staff, plansCreated });
