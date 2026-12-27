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
    return res.status(500).json({ error: "Account deletion is not configured." });
  }

  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";

  if (!token) return res.status(401).json({ error: "Please sign in again." });
  if (req.body?.confirmation !== "DELETE") {
    return res.status(400).json({ error: "Deletion confirmation is required." });
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(token);

    if (authError || !authData.user) {
      return res.status(401).json({ error: "Your login session has expired. Please sign in again." });
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (authData.user.email) {
      const { error: legacyDeleteError } = await adminClient
        .from("conversion_credits")
        .delete()
        .eq("customer_email", authData.user.email);
      if (legacyDeleteError) {
        console.error("LedgerLift legacy account credit cleanup failed.");
        return res.status(500).json({ error: "We couldn't finish deleting your account. Please contact support." });
      }
    }

    // Website and Android credit data is removed independently via the Auth-user cascades.
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(authData.user.id);
    if (deleteError) {
      console.error("LedgerLift Auth account deletion failed.");
      return res.status(500).json({ error: "We couldn't finish deleting your account. Please try again." });
    }

    return res.status(200).json({ success: true });
  } catch {
    console.error("LedgerLift account deletion failed unexpectedly.");
    return res.status(500).json({ error: "We couldn't finish deleting your account. Please try again." });
  }
}
