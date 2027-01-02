import Stripe from "stripe";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const config = { api: { bodyParser: false } };

async function getRawBody(req: any): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

async function sendGa4Purchase(session: Stripe.Checkout.Session, purchase: { credits: number; label: string }) {
  const measurementId = process.env.GA4_MEASUREMENT_ID;
  const apiSecret = process.env.GA4_API_SECRET;
  const clientId = session.client_reference_id;

  // Only send analytics for a client ID supplied after analytics consent.
  if (!measurementId || !apiSecret || !clientId || !/^\d+\.\d+$/.test(clientId)) {
    return { sent: false };
  }

  const value = (session.amount_total ?? 0) / 100;
  const endpoint = "https://www.google-analytics.com/mp/collect?measurement_id="
    + encodeURIComponent(measurementId) + "&api_secret=" + encodeURIComponent(apiSecret);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: clientId,
      events: [{
        name: "purchase",
        params: {
          transaction_id: session.id,
          value,
          currency: "GBP",
          engagement_time_msec: 1,
          items: [{
            item_id: "ledgerlift_" + purchase.label,
            item_name: "LedgerLift " + purchase.label + " conversion pack",
            price: value,
            quantity: 1
          }]
        }
      }]
    })
  });

  if (!response.ok) {
    throw new Error("GA4 Measurement Protocol returned HTTP " + response.status);
  }
  return { sent: true };
}

async function findUserByEmail(supabase: SupabaseClient, email: string) {
  const target = email.trim().toLowerCase();
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const user = data.users.find((item) => item.email?.toLowerCase() === target);
    if (user) return user;
    if (data.users.length < 1000) break;
  }
  return null;
}

async function sendPurchaseSignInEmail(supabase: SupabaseClient, supabaseAnon: SupabaseClient, eventId: string, userId: string, email: string, credits: number, packageLabel: string) {
  const { error: insertError } = await supabase.from("purchase_email_notifications").upsert({
    stripe_event_id: eventId, user_id: userId, email, credits, status: "pending",
  }, { onConflict: "stripe_event_id", ignoreDuplicates: true });
  if (insertError) throw insertError;

  const { data: claimed, error: claimError } = await supabase.rpc("claim_purchase_email_notification", { p_event_id: eventId });
  if (claimError) throw claimError;
  const claim = Array.isArray(claimed) ? claimed[0] : claimed;
  if (!claim) {
    const { data: existing, error: readError } = await supabase.from("purchase_email_notifications")
      .select("status").eq("stripe_event_id", eventId).maybeSingle();
    if (readError) throw readError;
    return { sent: existing?.status === "sent", inProgress: existing?.status === "sending" };
  }

  const redirectUrl = new URL("/", process.env.LEDGERLIFT_APP_URL || "https://ledgerlift-beige.vercel.app");
  redirectUrl.searchParams.set("purchase", "success");
  redirectUrl.searchParams.set("credits", String(credits));
  redirectUrl.searchParams.set("package", packageLabel);

  const { error: emailError } = await supabaseAnon.auth.signInWithOtp({
    email, options: { emailRedirectTo: redirectUrl.toString(), shouldCreateUser: false },
  });
  if (emailError) {
    await supabase.from("purchase_email_notifications").update({
      status: "pending", last_error: emailError.message.slice(0, 1000), updated_at: new Date().toISOString(),
    }).eq("stripe_event_id", eventId);
    throw emailError;
  }

  const { error: markSentError } = await supabase.from("purchase_email_notifications").update({
    status: "sent", sent_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString(),
  }).eq("stripe_event_id", eventId);
  if (markSentError) throw markSentError;
  return { sent: true, inProgress: false };
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  const signature = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!signature || !webhookSecret || !stripeKey || !supabaseUrl || !serviceKey || !anonKey) {
    return res.status(503).json({ error: "Payment processing is not configured in this environment." });
  }
  const stripe = new Stripe(stripeKey);
  const supabase = createClient(supabaseUrl, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const supabaseAnon = createClient(supabaseUrl, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  let event: Stripe.Event;
  try { event = stripe.webhooks.constructEvent(await getRawBody(req), signature, webhookSecret); }
  catch { return res.status(400).json({ error: "Invalid Stripe webhook signature" }); }
  if (event.livemode !== true) return res.status(400).json({ error: "Live webhook only accepts live-mode events" });

  if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    try {
      const eventSubscription = event.data.object as Stripe.Subscription;
      // Stripe may retry or deliver lifecycle events out of order. Read the current
      // subscription from Stripe instead of applying potentially stale event payload.
      const eventSubscriptionCurrent = await stripe.subscriptions.retrieve(eventSubscription.id);
      const eventCustomerId = typeof eventSubscriptionCurrent.customer === "string"
        ? eventSubscriptionCurrent.customer : eventSubscriptionCurrent.customer.id;
      // A customer can have more than one subscription record (for example after
      // cancelling and resubscribing). Prefer the newest active subscription so a
      // delayed event from an older subscription cannot downgrade the current plan.
      const customerSubscriptions = await stripe.subscriptions.list({
        customer: eventCustomerId,
        status: "all",
        limit: 100,
      });
      const activeSubscriptions = customerSubscriptions.data
        .filter((item) => item.status === "active" || item.status === "trialing")
        .sort((a, b) => b.created - a.created);
      const subscription = activeSubscriptions[0] || eventSubscriptionCurrent;
      const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
      const userId = subscription.metadata?.ledgerlift_user_id;
      const plan = subscription.metadata?.ledgerlift_plan;
      if (!userId || (plan !== "pro" && plan !== "business")) {
        return res.status(400).json({ error: "Subscription is missing LedgerLift account metadata" });
      }
      const customer = await stripe.customers.retrieve(customerId);
      if ("deleted" in customer || customer.metadata?.ledgerlift_user_id !== userId) {
        return res.status(400).json({ error: "Stripe customer does not match the LedgerLift account" });
      }
      const active = subscription.status === "active" || subscription.status === "trialing";
      const periodStart = (subscription as any).current_period_start;
      const periodEnd = (subscription as any).current_period_end;
      const { error } = await supabase.from("ledgerlift_entitlements").upsert({
        user_id: userId,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscription.id,
        plan: active ? plan : "free",
        subscription_status: subscription.status,
        current_period_start: periodStart ? new Date(periodStart * 1000).toISOString() : null,
        current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: "user_id" });
      if (error) throw error;
      return res.status(200).json({ received: true, subscriptionStatus: subscription.status, plan: active ? plan : "free" });
    } catch (error) {
      console.error("LedgerLift subscription webhook failed:", error);
      return res.status(500).json({ error: "Subscription update failed" });
    }
  }

  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") {
    return res.status(200).json({ received: true });
  }
  try {
    const session = event.data.object as Stripe.Checkout.Session;
    // Subscription checkouts are fulfilled by customer.subscription.* events; never treat them as credit packs.
    if (session.mode === "subscription") return res.status(200).json({ received: true, message: "Subscription handled by subscription lifecycle webhook." });
    if (session.payment_status !== "paid") return res.status(200).json({ received: true, message: "Payment not yet paid" });
    if (session.currency !== "gbp") return res.status(400).json({ error: "Unexpected currency" });
    const creditPackages: Record<number, { credits: number; label: string }> = {
      299: { credits: 1, label: "single" },
      999: { credits: 10, label: "ten" },
      2499: { credits: 30, label: "thirty" },
    };
    const purchase = creditPackages[session.amount_total ?? -1];
    if (!purchase) return res.status(400).json({ error: "Unrecognised payment amount" });
    const email = session.customer_details?.email || session.customer_email;
    if (!email) return res.status(400).json({ error: "Customer email missing" });
    const user = await findUserByEmail(supabase, email);
    if (!user) return res.status(400).json({ error: "No matching LedgerLift account found" });
    const { data, error } = await supabase.rpc("fulfill_stripe_credit", {
      p_user_id: user.id, p_credits: purchase.credits, p_event_id: event.id, p_transaction_type: "stripe_payment",
    });
    if (error) throw error;
    const emailResult = await sendPurchaseSignInEmail(supabase, supabaseAnon, event.id, user.id, email, purchase.credits, purchase.label);

    // Stable Stripe session ID lets GA4 deduplicate purchase webhook retries.
    const analyticsResult = await sendGa4Purchase(session, purchase);
    return res.status(200).json({
      received: true,
      creditsAwarded: data ? purchase.credits : 0,
      duplicate: data === false,
      signInEmailSent: emailResult.sent,
      emailInProgress: emailResult.inProgress,
      ga4PurchaseSent: analyticsResult.sent,
    });
  } catch (error) {
    console.error("LedgerLift webhook processing failed:", error);
    return res.status(500).json({ error: "Payment processing failed" });
  }
}