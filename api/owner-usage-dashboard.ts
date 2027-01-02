import { createClient } from "@supabase/supabase-js";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "Method not allowed." }); }
  const url = process.env.SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ownerEmail = (process.env.LEDGERLIFT_OWNER_EMAIL || "").trim().toLowerCase();
  if (!url || !anon || !service || !ownerEmail) return res.status(503).json({ error: "Owner dashboard is not configured. Set LEDGERLIFT_OWNER_EMAIL in Vercel." });
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Sign in required." });
  const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: authData, error: authError } = await authClient.auth.getUser(token);
  if (authError || authData.user?.email?.toLowerCase() !== ownerEmail) return res.status(403).json({ error: "Owner access only." });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date();
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const [users, usage, entitlements, credits, transactions] = await Promise.all([
    admin.from("ledgerlift_entitlements").select("user_id", { count: "exact", head: true }),
    admin.from("ledgerlift_usage_events").select("id,plan,created_at", { count: "exact" }).gte("created_at", monthStart).limit(10000),
    admin.from("ledgerlift_entitlements").select("plan,subscription_status,current_period_end"),
    admin.from("credit_balances").select("balance"),
    admin.from("credit_transactions").select("created_at").gte("created_at", monthStart).limit(10000),
  ]);
  const failure = [users, usage, entitlements, credits, transactions].find(x => x.error);
  if (failure?.error) { console.error("Owner dashboard query failed", failure.error); return res.status(500).json({ error: "Unable to load dashboard data." }); }
  const active = (entitlements.data || []).filter(x => ["active","trialing"].includes(x.subscription_status) && x.current_period_end && new Date(x.current_period_end) > now);
  const planCounts = { free: 0, pro: 0, business: 0 };
  for (const row of active) {
    if (row.plan === "pro") planCounts.pro++;
    else if (row.plan === "business") planCounts.business++;
    else planCounts.free++;
  }
  const usageRows = usage.data || [];
  const totalCredits = (credits.data || []).reduce((sum, row) => sum + Number(row.balance || 0), 0);
  const transactionRows = transactions.data || [];
  const estimatedMrrPence = planCounts.pro * 899 + planCounts.business * 1999;
  return res.status(200).json({
    generatedAt: now.toISOString(),
    monthToDate: { recordedConversions: usage.count ?? usageRows.length, free: usageRows.filter(x => x.plan === "free").length, pro: usageRows.filter(x => x.plan === "pro").length, business: usageRows.filter(x => x.plan === "business").length },
    customers: { accountsWithEntitlements: users.count ?? 0, activePro: planCounts.pro, activeBusiness: planCounts.business, activeSubscriptions: active.length },
    estimatedMonthlyRecurringRevenueGBP: (estimatedMrrPence / 100).toFixed(2),
    outstandingOneOffCredits: totalCredits,
    creditTransactionsThisMonth: transactionRows.length,
    infrastructureCostGBP: null,
    infrastructureCostNote: "Actual Vercel and Supabase billing totals are not available through this app dashboard. Check provider billing pages; do not treat this as £0.",
  });
}
