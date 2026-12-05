import { createClient } from "@supabase/supabase-js";

const [slug, gymName, ownerName, phone] = process.argv.slice(2);
if (!slug || !gymName || !ownerName || !phone) {
  console.error(
    "Usage: node supabase/scripts/bootstrap-owner.mjs <slug> <gymName> <ownerName> <+251...>",
  );
  process.exit(1);
}

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
);

const { data: gym, error: gymErr } = await supabase
  .from("gyms")
  .upsert({ slug, name: gymName }, { onConflict: "slug" })
  .select("id, slug, name")
  .single();

if (gymErr) throw gymErr;

const { data: staff, error: staffErr } = await supabase
  .from("gym_staff")
  .upsert(
    {
      gym_id: gym.id,
      full_name: ownerName,
      phone,
      role: "owner",
      is_active: true,
    },
    { onConflict: "gym_id,phone_digits" },
  )
  .select()
  .single();

if (staffErr) throw staffErr;
console.log("Bootstrapped gym & owner:", { gym, staff });
