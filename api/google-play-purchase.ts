import { createHash } from "node:crypto";
import { GoogleAuth } from "google-auth-library";
import { createClient } from "@supabase/supabase-js";

const CREDIT_PRODUCTS: Record<string, number> = {
  ledgerlift_single_conversion: 1,
  ledgerlift_10_conversions: 10,
  ledgerlift_30_conversions: 30,
};

type GoogleProductPurchase = {
  purchaseState?: number;
  consumptionState?: number;
  productId?: string;
  quantity?: number;
  obfuscatedExternalAccountId?: string;
};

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

function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

function getGoogleAuth() {
  const rawCredentials = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!rawCredentials) throw new Error("Google Play service account is not configured.");

  let credentials: Record<string, unknown>;
  try {
    credentials = JSON.parse(rawCredentials);
  } catch {
    throw new Error("Google Play service account configuration is invalid.");
  }

  return new GoogleAuth({
    credentials,
    scopes: ["https://www.googleapis.com/auth/androidpublisher"],
  });
}

async function consumeGooglePlayProduct(
  client: Awaited<ReturnType<GoogleAuth["getClient"]>>,
  packageName: string,
  productId: string,
  purchaseToken: string
) {
  const url =
    "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" +
    `${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`;

  await client.request({ url, method: "POST" });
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
  const packageName = process.env.GOOGLE_PLAY_PACKAGE_NAME || "com.ledgerlift.app";

  if (!supabaseUrl || !anonKey || !serviceKey || !process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({ error: "Google Play purchase verification is not configured yet." });
  }

  const authorization = req.headers.authorization || "";
  const accessToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  const productId = req.body?.productId;
  const purchaseToken = req.body?.purchaseToken;

  if (!accessToken) return res.status(401).json({ error: "Please sign in again." });
  if (typeof productId !== "string" || !(productId in CREDIT_PRODUCTS)) {
    return res.status(400).json({ error: "Unrecognised Google Play product." });
  }
  if (typeof purchaseToken !== "string" || purchaseToken.length < 20 || purchaseToken.length > 4096) {
    return res.status(400).json({ error: "Invalid Google Play purchase token." });
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return res.status(401).json({ error: "Your login session has expired. Please sign in again." });
    }

    const accountToken = sha256(authData.user.id);
    const tokenHash = sha256(purchaseToken);
    const idempotencyKey = `google_play:${tokenHash}`;

    const googleAuth = getGoogleAuth();
    const googleClient = await googleAuth.getClient();
    const verifyUrl =
      "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/" +
      `${encodeURIComponent(packageName)}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}`;

    const verification = await googleClient.request<GoogleProductPurchase>({
      url: verifyUrl,
      method: "GET",
    });
    const purchase = verification.data;

    if (
      purchase.productId !== productId ||
      purchase.purchaseState !== 0 ||
      Number(purchase.quantity ?? 1) !== 1
    ) {
      return res.status(402).json({ error: "Google Play has not confirmed this purchase as complete." });
    }

    if (purchase.obfuscatedExternalAccountId !== accountToken) {
      return res.status(403).json({ error: "This purchase is not linked to the signed-in LedgerLift account." });
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: existing, error: existingError } = await adminClient
      .from("android_credit_transactions")
      .select("id")
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (existingError) throw existingError;

    if (!existing && Number(purchase.consumptionState ?? 0) !== 0) {
      return res.status(409).json({ error: "This Google Play purchase has already been consumed and cannot be credited again." });
    }

    const { data: fulfilment, error: fulfilmentError } = await adminClient.rpc(
      "fulfill_google_play_credit",
      {
        p_user_id: authData.user.id,
        p_credits: CREDIT_PRODUCTS[productId],
        p_idempotency_key: idempotencyKey,
      }
    );

    if (fulfilmentError || !fulfilment?.success) {
      console.error("LedgerLift Android purchase fulfilment failed.");
      return res.status(500).json({ error: "Your purchase was verified, but Android credits could not be added yet. Please retry." });
    }

    let consumed = Number(purchase.consumptionState ?? 0) === 1;
    if (!consumed) {
      try {
        await consumeGooglePlayProduct(googleClient, packageName, productId, purchaseToken);
        consumed = true;
      } catch {
        // A retry finds the database idempotency record and retries consumption without double-crediting.
        console.error("LedgerLift Google Play consumption is pending retry.");
      }
    }

    const { data: balanceRow, error: balanceError } = await adminClient
      .from("android_credit_balances")
      .select("balance")
      .eq("user_id", authData.user.id)
      .single();
    if (balanceError) throw balanceError;

    return res.status(200).json({
      success: true,
      creditsAwarded: Number(fulfilment.credits_awarded ?? 0),
      balance: Number(balanceRow.balance),
      alreadyProcessed: Boolean(fulfilment.already_processed),
      purchaseConsumed: consumed,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("invalid_grant") || message.includes("unauthorized_client")) {
      console.error("Google Play verification credentials could not authenticate.");
    } else {
      console.error("LedgerLift Google Play verification failed.");
    }
    return res.status(502).json({ error: "We couldn't verify this Google Play purchase. Please try again." });
  }
}
