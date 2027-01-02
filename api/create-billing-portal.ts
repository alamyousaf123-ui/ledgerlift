import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";


export default async function handler(req: any, res: any) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  try {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secretKey || !supabaseUrl || !serviceKey) {
      return res.status(503).json({ error: "Billing management is not configured in this environment." });
    }
    const stripe = new Stripe(secretKey);
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Please sign in first." });
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    const { data: entitlement, error: readError } = await supabase.from("ledgerlift_entitlements")
      .select("stripe_customer_id").eq("user_id", user.id).maybeSingle();
    if (readError) throw readError;
    if (!entitlement?.stripe_customer_id) return res.status(404).json({ error: "No subscription billing account was found." });
    const customer = await stripe.customers.retrieve(entitlement.stripe_customer_id);
    if (customer.deleted || customer.metadata?.ledgerlift_user_id !== user.id) {
      return res.status(403).json({ error: "The billing account could not be verified for this user." });
    }
    const portal = await stripe.billingPortal.sessions.create({
      customer: entitlement.stripe_customer_id,
      return_url: process.env.LEDGERLIFT_APP_URL || "https://ledgerlift-beige.vercel.app",
    });
    return res.status(200).json({ url: portal.url });
  } catch (error) {
    console.error("LedgerLift billing portal failed:", error);
    return res.status(500).json({ error: "Unable to open subscription management." });
  }
}
