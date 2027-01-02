import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

const prices: Record<string, string> = {
  pro: "price_1UtHZYFjX87mW4F6c3lKcfDi",
  business: "price_1UtHZbFjX87mW4F6PfpnZXC6",
};

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  try {
    const secretKey = process.env.STRIPE_SECRET_KEY;
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!secretKey || !supabaseUrl || !serviceKey) {
      return res.status(503).json({ error: "Subscription checkout is not configured in this environment." });
    }
    const stripe = new Stripe(secretKey);
    const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token) return res.status(401).json({ error: "Please sign in first." });
    const { data: { user }, error } = await supabase.auth.getUser(token);
    if (error || !user?.email) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
    const plan = req.body?.plan;
    if (plan !== "pro" && plan !== "business") return res.status(400).json({ error: "Invalid subscription plan." });

    const { data: entitlement, error: entitlementError } = await supabase.from("ledgerlift_entitlements")
      .select("stripe_customer_id,subscription_status").eq("user_id", user.id).maybeSingle();
    if (entitlementError) throw entitlementError;
    if (entitlement?.subscription_status === "active" || entitlement?.subscription_status === "trialing") {
      return res.status(409).json({ error: "You already have an active subscription. Use Manage subscription instead." });
    }

    // Only reuse a Stripe customer explicitly linked to this LedgerLift user.
    // Email-only matching can attach another account's customer when addresses are shared.
    let customerId: string | undefined;
    if (entitlement?.stripe_customer_id) {
      const linkedCustomer = await stripe.customers.retrieve(entitlement.stripe_customer_id);
      if (!("deleted" in linkedCustomer) &&
          linkedCustomer.metadata?.ledgerlift_user_id === user.id &&
          linkedCustomer.email?.toLowerCase() === user.email.toLowerCase()) {
        customerId = linkedCustomer.id;
      }
    }
    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { ledgerlift_user_id: user.id },
      });
      customerId = customer.id;
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: prices[plan], quantity: 1 }],
      success_url: (process.env.LEDGERLIFT_APP_URL || "https://ledgerlift-beige.vercel.app") + "/?subscription=success",
      cancel_url: (process.env.LEDGERLIFT_APP_URL || "https://ledgerlift-beige.vercel.app") + "/?subscription=cancelled",
      client_reference_id: user.id,
      subscription_data: { metadata: { ledgerlift_user_id: user.id, ledgerlift_plan: plan } },
      metadata: { ledgerlift_user_id: user.id, ledgerlift_plan: plan },
    });
    const { error: saveCustomerError } = await supabase.from("ledgerlift_entitlements")
      .upsert({ user_id: user.id, stripe_customer_id: customerId }, { onConflict: "user_id" });
    if (saveCustomerError) {
      console.error("LedgerLift Stripe customer link could not be saved:", saveCustomerError);
      return res.status(500).json({ error: "We couldn't finish setting up billing. Please try again." });
    }
    return res.status(200).json({ url: session.url });
  } catch (error) {
    console.error("LedgerLift subscription checkout failed:", error);
    return res.status(500).json({ error: "Unable to start subscription checkout. Please try again." });
  }
}
