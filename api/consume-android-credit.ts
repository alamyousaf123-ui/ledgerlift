import { createClient } from "@supabase/supabase-js";

function setCors(req: any, res: any) {
  const allowedOrigins = new Set([
    "https://ledgerlift-beige.vercel.app",
    "https://localhost",
    "http://localhost",
    "capacitor://localhost",
  ]);
  const origin = req.headers.origin;
  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export default async function handler(req: any, res: any) {
  setCors(req, res);

  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    return res.status(500).json({ error: "Android credit service is not configured." });
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const requestId = req.body?.requestId;

  if (!token) return res.status(401).json({ error: "Please sign in again." });
  if (typeof requestId !== "string" || requestId.length < 8 || requestId.length > 100) {
    return res.status(400).json({ error: "Invalid Android download request." });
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
    const { data, error } = await adminClient.rpc("consume_android_conversion_credit", {
      p_user_id: authData.user.id,
      p_request_id: requestId,
    });

    if (error) {
      console.error("LedgerLift Android credit deduction failed.");
      return res.status(500).json({ error: "We couldn't use your Android credit. Please try again." });
    }

    if (!data?.success) {
      return res.status(402).json({
        error: "You have no Android credits left. Please buy another package in the app.",
        balance: Number(data?.balance ?? 0),
      });
    }

    return res.status(200).json({
      success: true,
      balance: Number(data.balance ?? 0),
      alreadyProcessed: Boolean(data.already_processed),
    });
  } catch {
    console.error("LedgerLift Android credit endpoint failed.");
    return res.status(500).json({ error: "Something went wrong. Please try again." });
  }
}
