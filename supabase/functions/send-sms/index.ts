import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const JSON_HEADERS = { "Content-Type": "application/json" };

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: JSON_HEADERS,
    });
  }

  const rawBody = await req.text();
  const hookSecret = Deno.env
    .get("SEND_SMS_HOOK_SECRET")
    ?.replace(/^v1,whsec_/, "");

  if (!hookSecret) {
    return new Response(
      JSON.stringify({ error: "Missing SEND_SMS_HOOK_SECRET" }),
      { status: 500, headers: JSON_HEADERS },
    );
  }

  let payload: { user?: { phone?: string }; sms?: { otp?: string } };
  try {
    const wh = new Webhook(hookSecret);
    payload = wh.verify(rawBody, req.headers) as typeof payload;
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid webhook signature" }),
      { status: 401, headers: JSON_HEADERS },
    );
  }

  const phone = payload.user?.phone ?? "";
  const otp = payload.sms?.otp ?? "";
  const digits = phone.replace(/\D/g, "");

  if (!digits || !otp) {
    return new Response(JSON.stringify({ error: "Missing phone or otp" }), {
      status: 400,
      headers: JSON_HEADERS,
    });
  }

  // Allowlist check using service_role
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  const [{ data: staff }, { data: member }] = await Promise.all([
    supabase
      .from("gym_staff")
      .select("id")
      .eq("phone_digits", digits)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle(),
    supabase
      .from("members")
      .select("id")
      .eq("phone_digits", digits)
      .is("anonymized_at", null)
      .limit(1)
      .maybeSingle(),
  ]);

  if (!staff && !member) {
    return new Response(JSON.stringify({ error: "Phone not registered" }), {
      status: 403,
      headers: JSON_HEADERS,
    });
  }

  // Per-phone (5 / 15m) and per-IP (20 / 15m) rate limits (ASSUMPTION A19)
  const forwardedFor = req.headers.get("x-forwarded-for") ?? "";
  const clientIp =
    forwardedFor.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    null;

  const { data: rateResult, error: rateError } = await supabase.rpc(
    "check_sms_rate_limit",
    {
      p_phone_digits: digits,
      p_ip_address: clientIp,
      p_max_per_phone: 5,
      p_max_per_ip: 20,
      p_window_minutes: 15,
    },
  );

  if (rateError) {
    return new Response(
      JSON.stringify({ error: "Rate limit check failed" }),
      { status: 500, headers: JSON_HEADERS },
    );
  }

  if (rateResult && rateResult.allowed === false) {
    return new Response(
      JSON.stringify({
        error: "Too many verification code requests. Please wait 15 minutes and try again.",
        reason: rateResult.reason,
      }),
      { status: 429, headers: JSON_HEADERS },
    );
  }

  // Dev bypass vs. Production AfroMessage
  if (Deno.env.get("AFROMESSAGE_ENABLED") !== "true") {
    console.log(`[DEV SMS] To: ${phone} | OTP: ${otp}`);
    return new Response(JSON.stringify({ ok: true, dev: true }), {
      headers: JSON_HEADERS,
    });
  }

  const res = await fetch("https://api.afromessage.com/api/send", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Deno.env.get("AFROMESSAGE_TOKEN")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: Deno.env.get("AFROMESSAGE_FROM") || undefined,
      sender: Deno.env.get("AFROMESSAGE_SENDER_ID"),
      to: phone,
      message: `Your GymLink verification code is ${otp}.`,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    return new Response(
      JSON.stringify({ error: "AfroMessage failed", detail: errText }),
      { status: 502, headers: JSON_HEADERS },
    );
  }

  return new Response(JSON.stringify({ ok: true }), {
    headers: JSON_HEADERS,
  });
});
