import Stripe from "stripe";
import { createClient } from "@supabase/supabase-js";

export const config = {
  api: {
    bodyParser: false,
  },
};

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!);

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

async function getRawBody(req: any): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  return Buffer.concat(chunks);
}

async function findUserByEmail(email: string) {
  const target = email.trim().toLowerCase();

  for (let page = 1; page <= 100; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 1000,
    });

    if (error) throw error;

    const user = data.users.find(
      (item) => item.email?.toLowerCase() === target
    );

    if (user) return user;
    if (data.users.length < 1000) break;
  }

  return null;
}

/**
 * Sandbox-only Stripe webhook.
 * This route is deliberately separate from /api/stripe-webhook so test
 * signing secrets never replace or interfere with the live webhook secret.
 * It also rejects any event that Stripe marks as live mode.
 */
export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const signature = req.headers["stripe-signature"];
  const webhookSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET;

  if (!process.env.STRIPE_SECRET_KEY ||
      !process.env.SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY ||
      !signature ||
      !webhookSecret) {
    return res.status(500).json({
      error: "Sandbox webhook configuration is incomplete",
    });
  }

  let event: Stripe.Event;

  try {
    const rawBody = await getRawBody(req);
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch {
    return res.status(400).json({
      error: "Invalid sandbox Stripe webhook signature",
    });
  }

  if (event.livemode !== false) {
    return res.status(400).json({
      error: "Live-mode events are not accepted by the sandbox webhook",
    });
  }

  if (
    event.type !== "checkout.session.completed" &&
    event.type !== "checkout.session.async_payment_succeeded"
  ) {
    return res.status(200).json({ received: true, sandbox: true });
  }

  try {
    const session = event.data.object as Stripe.Checkout.Session;

    if (session.payment_status !== "paid") {
      return res.status(200).json({
        received: true,
        sandbox: true,
        message: "Payment not yet paid",
      });
    }

    if (session.currency !== "gbp") {
      return res.status(400).json({ error: "Unexpected currency" });
    }

    const creditPackages: Record<number, number> = {
      299: 1,
      999: 10,
      2499: 30,
    };

    const credits = creditPackages[session.amount_total ?? -1];

    if (!credits) {
      return res.status(400).json({
        error: "Unrecognised payment amount",
      });
    }

    const email =
      session.customer_details?.email ||
      session.customer_email;

    if (!email) {
      return res.status(400).json({
        error: "Customer email missing",
      });
    }

    const user = await findUserByEmail(email);

    if (!user) {
      return res.status(400).json({
        error: "No matching LedgerLift account found",
      });
    }

    const { data, error } = await supabase.rpc(
      "fulfill_stripe_credit",
      {
        p_user_id: user.id,
        p_credits: credits,
        p_event_id: event.id,
        p_transaction_type: "stripe_payment",
      }
    );

    if (error) throw error;

    return res.status(200).json({
      received: true,
      sandbox: true,
      creditsAwarded: data ? credits : 0,
      duplicate: data === false,
    });
  } catch (error) {
    console.error("LedgerLift sandbox webhook processing failed:", error);

    return res.status(500).json({
      error: "Sandbox payment processing failed",
    });
  }
}
