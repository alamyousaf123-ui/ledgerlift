import { createClient } from "@supabase/supabase-js";

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return res.status(500).json({ error: "Credit service is not configured." });
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  const requestId = req.body?.requestId;

  if (!token) {
    return res.status(401).json({ error: "Please sign in again." });
  }
  if (typeof requestId !== "string" || requestId.length < 8 || requestId.length > 100) {
    return res.status(400).json({ error: "Invalid download request." });
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);

    if (authError || !authData.user) {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await adminClient.rpc("consume_conversion_credit", {
      p_user_id: authData.user.id,
      p_request_id: requestId,
    });

    if (error) {
      console.error("Credit deduction failed:", error.message);
      return res.status(500).json({ error: "We couldn't use your credit. Please try again." });
    }
    if (!data?.success) {
      return res.status(402).json({
        error: "You have no credits left. Please buy more conversions.",
        balance: Number(data?.balance ?? 0),
      });
    }

    // Keep the usage ledger in sync even when a credit request is retried.
    // If this write fails, return an error so the same idempotent request can retry it.
    const { data: entitlement, error: entitlementError } = await adminClient
      .from("ledgerlift_entitlements")
      .select("plan")
      .eq("user_id", authData.user.id)
      .maybeSingle();
    if (entitlementError) {
      console.error("Could not read LedgerLift plan for usage ledger:", entitlementError.message);
      return res.status(500).json({ error: "Your credit was processed, but we couldn't update usage history. Please retry this download." });
    }
    const { error: usageError } = await adminClient.from("ledgerlift_usage_events").upsert({
      user_id: authData.user.id,
      request_id: requestId,
      plan: entitlement?.plan || "free",
    }, { onConflict: "user_id,request_id", ignoreDuplicates: true });
    if (usageError) {
      console.error("Could not record credit-funded usage:", usageError.message);
      return res.status(500).json({ error: "Your credit was processed, but we couldn't update usage history. Please retry this download." });
    }

    return res.status(200).json({
      success: true,
      balance: Number(data.balance ?? 0),
      alreadyProcessed: Boolean(data.already_processed),
    });
  } catch (error) {
    console.error("Credit deduction error:", error);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
