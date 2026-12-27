import { createHmac, timingSafeEqual } from "node:crypto";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supplied = typeof req.query?.token === "string" ? req.query.token : "";
  const expected = process.env.LEDGERLIFT_TEST_REPLAY_TOKEN || "";
  if (!expected || supplied.length !== expected.length ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))) {
    return res.status(404).json({ error: "Not found" });
  }

  const webhookSecret = process.env.STRIPE_TEST_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return res.status(500).json({ error: "Sandbox webhook is not configured" });
  }

  // Replays exactly one already-paid sandbox Checkout Session. The original
  // event ID is preserved, so credit fulfillment remains idempotent.
  const event = {
    id: "evt_1UrGkC2HIxU98Q1utgJn7J1k",
    object: "event",
    api_version: "2026-12-16.endive",
    created: 1798375212,
    data: {
      object: {
        id: "cs_test_a0sGBCdCg26McmF7yMBXMbfolzMiNvwIYlum4ctzCJMns4560BGZaQlk6h",
        object: "checkout.session",
        amount_total: 299,
        currency: "gbp",
        payment_status: "paid",
        customer_details: {
          email: "alam.yousaf@hotmail.com",
        },
        customer_email: null,
      },
    },
    livemode: false,
    pending_webhooks: 1,
    type: "checkout.session.completed",
  };

  const payload = JSON.stringify(event);
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", webhookSecret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");

  try {
    const base = process.env.LEDGERLIFT_APP_URL || "https://ledgerlift-beige.vercel.app";
    const response = await fetch(`${base}/api/stripe-webhook-test`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "stripe-signature": `t=${timestamp},v1=${signature}`,
      },
      body: payload,
    });

    const responseText = await response.text();
    return res.status(response.status).send(responseText);
  } catch (error) {
    console.error("Sandbox test event replay failed:", error);
    return res.status(502).json({ error: "Could not replay sandbox test event" });
  }
}
