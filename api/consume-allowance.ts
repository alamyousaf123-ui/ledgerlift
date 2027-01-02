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
    return res.status(500).json({ error: "Usage service is not configured." });
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const requestId = req.body?.requestId;
  if (!token) return res.status(401).json({ error: "Please sign in to use your daily allowance." });
  if (typeof requestId !== "string" || requestId.length < 8 || requestId.length > 100) {
    return res.status(400).json({ error: "Invalid conversion request." });
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);
    if (authError || !authData.user) {
      return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await admin.rpc("consume_ledgerlift_allowance", {
      p_user_id: authData.user.id,
      p_request_id: requestId,
    });
    if (error) {
      console.error("LedgerLift usage check failed:", error.message);
      return res.status(500).json({ error: "We couldn't check your allowance. Please try again." });
    }
    if (!data?.success) {
      return res.status(429).json({
        error: data?.plan === "free"
          ? "Your two free conversions for today have been used. Please try again tomorrow."
          : "Your plan's monthly conversion allowance has been used.",
        plan: data?.plan,
        used: Number(data?.used ?? 0),
        limit: Number(data?.limit ?? 0),
      });
    }
    return res.status(200).json({
      success: true,
      plan: data.plan,
      used: Number(data.used ?? 0),
      limit: Number(data.limit ?? 0),
      alreadyProcessed: Boolean(data.already_processed),
    });
  } catch (error) {
    console.error("LedgerLift usage endpoint error:", error);
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
