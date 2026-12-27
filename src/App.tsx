import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { NativePurchases, PURCHASE_TYPE } from "@capgo/native-purchases";
import { createClient, type User } from "@supabase/supabase-js";
import * as XLSX from "xlsx";
import { extractInvoice } from "./extract";

type InvoiceData = {
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  total: string;
  currency: string;
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const purchasesEnabled = import.meta.env.VITE_ENABLE_PURCHASES === "true";
const isNativeApp = Capacitor.isNativePlatform();
const playBillingEnabled = isNativeApp && import.meta.env.VITE_ENABLE_GOOGLE_PLAY_BILLING === "true";
const apiOrigin = isNativeApp ? "https://ledgerlift-git-playstore-android-prep-ledger-lift1.vercel.app" : "";

const playCreditProducts = [
  { productIdentifier: "ledgerlift_single_conversion", label: "1 conversion", credits: 1 },
  { productIdentifier: "ledgerlift_10_conversions", label: "10 conversions", credits: 10 },
  { productIdentifier: "ledgerlift_30_conversions", label: "30 conversions", credits: 30 },
] as const;

function apiUrl(path: string) {
  return `${apiOrigin}${path}`;
}

async function obfuscatedPlayAccountId(userId: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(userId));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

type PlayStoreProduct = {
  identifier: string;
  title: string;
  priceString: string;
};

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : null;

const paymentLinks = {
  single: "https://buy.stripe.com/aFaeVd5Lr83th2J3Gg3sI01",
  ten: "https://buy.stripe.com/bJefZh5LrcjJdQx0u43sI02",
  thirty: "https://buy.stripe.com/dRmeVd1vb2J99Ah4Kk3sI00",
};

function paymentLinkForCustomer(link: string, customerEmail: string) {
  const url = new URL(link);
  url.searchParams.set("locked_prefilled_email", customerEmail);
  return url.toString();
}

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [deleteAccountMode, setDeleteAccountMode] = useState(
    () => new URLSearchParams(window.location.search).get("delete-account") === "1"
  );
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [playProducts, setPlayProducts] = useState<PlayStoreProduct[]>([]);
  const [playLoading, setPlayLoading] = useState(false);
  const [playError, setPlayError] = useState("");
  const [playBusyProduct, setPlayBusyProduct] = useState<string | null>(null);
  const [purchaseNotice] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("purchase") !== "success") return "";
    const creditsFromLink = Number(params.get("credits") || 0);
    if (creditsFromLink > 0) {
      return `Purchase confirmed. ${creditsFromLink} conversion credit${creditsFromLink === 1 ? "" : "s"} have been added to your account. Your balance is shown below.`;
    }
    return "Purchase confirmed. Your conversion credits are ready in your LedgerLift account.";
  });

  const [credits, setCredits] = useState<number | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [creditsError, setCreditsError] = useState("");
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);
  const [downloadBusy, setDownloadBusy] = useState(false);
  const [downloadRequestId, setDownloadRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;

    let mounted = true;

    supabase.auth.getSession().then(({ data, error }) => {
      if (!mounted) return;

      if (error) {
        setAuthMessage(error.message);
        return;
      }

      setUser(data.session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);

      if (session?.user) {
        setAuthMessage("You are signed in.");
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !isNativeApp) return;

    const supabaseClient = supabase;
    let disposed = false;
    let listener: { remove: () => Promise<void> } | undefined;

    async function handleAppUrl(url: string) {
      try {
        const deepLink = new URL(url);
        if (deepLink.protocol !== "com.ledgerlift.app:" || deepLink.hostname !== "login-callback") {
          return;
        }

        if (deepLink.searchParams.get("mode") === "delete-account") {
          setDeleteAccountMode(true);
        }

        const authCode = deepLink.searchParams.get("code");
        if (authCode) {
          const { error } = await supabaseClient.auth.exchangeCodeForSession(authCode);
          if (error) throw error;
          return;
        }

        const hashParams = new URLSearchParams(deepLink.hash.replace(/^#/, ""));
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");
        if (accessToken && refreshToken) {
          const { error } = await supabaseClient.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) throw error;
        }
      } catch (err) {
        setAuthMessage(err instanceof Error ? err.message : "We couldn't complete your sign-in.");
      }
    }

    CapacitorApp.addListener("appUrlOpen", ({ url }) => {
      void handleAppUrl(url);
    }).then((registeredListener) => {
      if (disposed) {
        void registeredListener.remove();
      } else {
        listener = registeredListener;
      }
    }).catch((err) => {
      setAuthMessage(err instanceof Error ? err.message : "Deep-link sign-in is unavailable.");
    });

    CapacitorApp.getLaunchUrl().then((launch) => {
      if (launch?.url) void handleAppUrl(launch.url);
    }).catch(() => undefined);

    return () => {
      disposed = true;
      if (listener) void listener.remove();
    };
  }, []);

  useEffect(() => {
    if (!playBillingEnabled || !user) {
      setPlayProducts([]);
      setPlayError("");
      return;
    }

    let cancelled = false;

    async function loadPlayProducts() {
      setPlayLoading(true);
      setPlayError("");
      try {
        const { isBillingSupported } = await NativePurchases.isBillingSupported();
        if (!isBillingSupported) {
          throw new Error("Google Play Billing is not available on this device.");
        }

        const { products } = await NativePurchases.getProducts({
          productIdentifiers: playCreditProducts.map((item) => item.productIdentifier),
          productType: PURCHASE_TYPE.INAPP,
        });

        if (!cancelled) {
          setPlayProducts(products as PlayStoreProduct[]);
          if (products.length === 0) {
            setPlayError("Google Play credit packages are not configured yet.");
          }
        }
      } catch (err) {
        if (!cancelled) {
          setPlayProducts([]);
          setPlayError(err instanceof Error ? err.message : "We couldn't load Google Play purchases.");
        }
      } finally {
        if (!cancelled) setPlayLoading(false);
      }
    }

    void loadPlayProducts();
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;

    async function loadCredits() {
      if (!supabase || !user) {
        setCredits(null);
        setCreditsError("");
        return;
      }

      setCreditsLoading(true);
      setCreditsError("");

      try {
        const balanceTable = isNativeApp ? "android_credit_balances" : "credit_balances";
        const { data, error } = await supabase
          .from(balanceTable)
          .select("balance")
          .eq("user_id", user.id)
          .maybeSingle();

        if (error) throw error;

        if (!cancelled) {
          setCredits(Number(data?.balance ?? 0));
        }
      } catch (err) {
        if (!cancelled) {
          setCreditsError(
            err instanceof Error
              ? err.message
              : "Unable to load your credit balance."
          );
        }
      } finally {
        if (!cancelled) {
          setCreditsLoading(false);
        }
      }
    }

    loadCredits();

    return () => {
      cancelled = true;
    };
  }, [user, balanceRefreshKey]);

  useEffect(() => {
    const handleWindowFocus = () => setBalanceRefreshKey((current) => current + 1);
    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, []);

  async function signIn() {
    if (!supabase) {
      setAuthMessage("Customer accounts are not configured yet.");
      return;
    }

    const cleanEmail = email.trim();

    if (!cleanEmail) {
      setAuthMessage("Please enter your email address.");
      return;
    }

    setAuthBusy(true);
    setAuthMessage("");

    try {
      const emailRedirectTo = isNativeApp
        ? `com.ledgerlift.app://login-callback?mode=${deleteAccountMode ? "delete-account" : "app"}`
        : deleteAccountMode
          ? `${window.location.origin}/?delete-account=1`
          : window.location.origin;

      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: { emailRedirectTo },
      });

      if (error) throw error;

      setAuthMessage(
        "Login link sent. Check your inbox and spam folder, then open the link on this device."
      );
    } catch (err) {
      setAuthMessage(
        err instanceof Error ? err.message : "We couldn't send the login link."
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;

    setAuthBusy(true);
    setAuthMessage("");

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;

      setUser(null);
      setCredits(null);
      setAuthMessage("You have signed out.");
    } catch (err) {
      setAuthMessage(
        err instanceof Error ? err.message : "We couldn't sign you out."
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function buyPlayPackage(productIdentifier: string) {
    if (!supabase || !user || !playBillingEnabled || playBusyProduct) return;

    const product = playProducts.find((item) => item.identifier === productIdentifier);
    if (!product) {
      setPlayError("This Google Play package is not available yet.");
      return;
    }

    setPlayBusyProduct(productIdentifier);
    setPlayError("");
    setAuthMessage("");

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your login session has expired. Please sign in again.");
      }

      const accountToken = await obfuscatedPlayAccountId(user.id);
      const purchase = await NativePurchases.purchaseProduct({
        productIdentifier,
        productType: PURCHASE_TYPE.INAPP,
        appAccountToken: accountToken,
        autoAcknowledgePurchases: false,
      });

      if (!purchase.purchaseToken) {
        throw new Error("Google Play did not return a purchase token. No credits were added.");
      }

      // The server verifies the purchase state and account binding directly with Google.
      const response = await fetch(apiUrl("/api/google-play-purchase"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({
          productId: purchase.productIdentifier,
          purchaseToken: purchase.purchaseToken,
        }),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "Google Play could not verify this purchase yet.");
      }

      if (typeof result.balance === "number") setCredits(result.balance);
      setBalanceRefreshKey((current) => current + 1);
      setAuthMessage(
        `Purchase confirmed. ${result.creditsAwarded ?? 0} conversion credits have been added to your LedgerLift account.`
      );
    } catch (err) {
      setPlayError(err instanceof Error ? err.message : "The Google Play purchase could not be completed.");
    } finally {
      setPlayBusyProduct(null);
    }
  }

  async function deleteAccount() {
    if (!supabase || !user) {
      setDeleteError("Sign in to your LedgerLift account before requesting deletion.");
      return;
    }

    const confirmed = window.confirm(
      "Permanently delete your LedgerLift account and associated conversion credits? This cannot be undone."
    );
    if (!confirmed) return;

    setDeleteBusy(true);
    setDeleteError("");

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your login session has expired. Please sign in again.");
      }

      const response = await fetch(apiUrl("/api/delete-account"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ confirmation: "DELETE" }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.error || "We couldn't delete your account.");
      }

      await supabase.auth.signOut({ scope: "local" });
      setUser(null);
      setCredits(null);
      setDeleteAccountMode(false);
      setAuthMessage("Your LedgerLift account and associated app data have been deleted.");
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "We couldn't delete your account.");
    } finally {
      setDeleteBusy(false);
    }
  }

  async function convert() {
    if (!file) return;
    if (!user) {
      setError("Please sign in before converting an invoice.");
      return;
    }
    if (credits === null || credits < 1) {
      setError("You need at least one credit to download an Excel file.");
      return;
    }

    setLoading(true);
    setError("");
    setData(null);

    try {
      const result = await extractInvoice(file);
      setData(result);
      setDownloadRequestId(crypto.randomUUID());
    } catch {
      setError("We couldn't read this PDF. Please try another invoice.");
    } finally {
      setLoading(false);
    }
  }

  async function downloadExcel() {
    if (!data || !supabase || !user || !downloadRequestId || downloadBusy) return;

    setDownloadBusy(true);
    setError("");

    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your login session has expired. Please sign in again.");
      }

      const worksheet = XLSX.utils.json_to_sheet([data]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Invoice");

      const consumeEndpoint = isNativeApp
        ? "/api/consume-android-credit"
        : "/api/consume-credit";
      const response = await fetch(apiUrl(consumeEndpoint), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionData.session.access_token}`,
        },
        body: JSON.stringify({ requestId: downloadRequestId }),
      });

      const result = await response.json();
      if (!response.ok || !result.success) {
        if (typeof result.balance === "number") setCredits(result.balance);
        throw new Error(result.error || "We couldn't use your credit. Please try again.");
      }

      setCredits(Number(result.balance));
      XLSX.writeFile(workbook, "LedgerLift-invoice.xlsx");
      setDownloadRequestId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The Excel file could not be downloaded.");
    } finally {
      setDownloadBusy(false);
    }
  }

  return (
    <main className="app">
      <header className="header">
        <h1>LedgerLift</h1>
        <p>Convert PDF invoices into Excel spreadsheets for small businesses, sole traders and bookkeepers.</p>
      </header>

      <section className="panel">
        <h2>Customer account</h2>

        {!supabase ? (
          <p className="error">
            Customer accounts are temporarily unavailable because the account
            connection is not configured.
          </p>
        ) : user ? (
          <div>
            <p>Signed in as: {user.email}</p>

            <h3>Your credits</h3>

            {creditsLoading ? (
              <p>Loading your balance...</p>
            ) : creditsError ? (
              <p className="error">{creditsError}</p>
            ) : (
              <p>
                Available credits: <strong>{credits ?? 0}</strong>
              </p>
            )}

            <button
              onClick={() => setBalanceRefreshKey((current) => current + 1)}
              disabled={creditsLoading}
            >
              {creditsLoading ? "Refreshing..." : "Refresh balance"}
            </button>

            {isNativeApp ? (
              <div className="purchase-section">
                <h3>Buy conversion credits</h3>
                <p>Secure one-off purchases through Google Play. No monthly subscription.</p>
                {playLoading && <p>Loading Google Play packages...</p>}
                {playError && <p className="error" role="alert">{playError}</p>}
                {playBillingEnabled && playProducts.length > 0 ? (
                  <div className="credit-pack-list">
                    {playCreditProducts.map((pack) => {
                      const storeProduct = playProducts.find((item) => item.identifier === pack.productIdentifier);
                      if (!storeProduct) return null;
                      return (
                        <button
                          key={pack.productIdentifier}
                          type="button"
                          className="purchase-button"
                          onClick={() => buyPlayPackage(pack.productIdentifier)}
                          disabled={Boolean(playBusyProduct) || !playBillingEnabled}
                        >
                          <span>{pack.label}</span>
                          <strong>
                            {playBusyProduct === pack.productIdentifier ? "Processing..." : storeProduct.priceString}
                          </strong>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="purchase-note">
                    Google Play credit packages will appear here once the store products and payment verification are configured.
                  </p>
                )}
              </div>
            ) : purchasesEnabled ? (
              <div className="purchase-section">
                <h3>Buy conversion credits</h3>
                <p>One-off payments. No monthly subscription.</p>
                <div className="credit-pack-list">
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.single, user.email ?? "")}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>1 conversion</span>
                    <strong>£2.99</strong>
                  </a>
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.ten, user.email ?? "")}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>10 conversions</span>
                    <strong>£9.99</strong>
                  </a>
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.thirty, user.email ?? "")}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>30 conversions</span>
                    <strong>£24.99</strong>
                  </a>
                </div>
                <p className="purchase-note">
                  Checkout opens securely with your signed-in email prefilled and locked.
                  After Stripe confirms payment, return here and tap Refresh balance.
                </p>
              </div>
            ) : (
              <div className="purchase-section">
                <h3>Credit packages</h3>
                <p>Online purchases will be enabled once payment fulfilment has passed its final checks.</p>
              </div>
            )}

            <button onClick={signOut} disabled={authBusy}>
              {authBusy ? "Signing out..." : "Sign out"}
            </button>
            <button type="button" onClick={() => { setDeleteAccountMode(true); setDeleteError(""); }}>
              Delete account
            </button>
          </div>
        ) : (
          <div>
            <p>Sign in with your email to access your customer account.</p>

            <label className="field-label" htmlFor="customer-email">Email address</label>
            <input
              id="customer-email"
              type="email"
              value={email}
              placeholder="Enter your email address"
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
            />

            <button
              onClick={signIn}
              disabled={authBusy || !email.trim()}
            >
              {authBusy ? "Sending..." : "Email me a login link"}
            </button>

            {!isNativeApp && purchasesEnabled && (
              <div className="purchase-section public-pricing">
                <h3>Simple one-off pricing</h3>
                <p>Choose a conversion pack after signing in. No monthly subscription.</p>
                <div className="credit-pack-list">
                  <div className="purchase-button">
                    <span>1 conversion</span>
                    <strong>£2.99</strong>
                  </div>
                  <div className="purchase-button">
                    <span>10 conversions</span>
                    <strong>£9.99</strong>
                  </div>
                  <div className="purchase-button">
                    <span>30 conversions</span>
                    <strong>£24.99</strong>
                  </div>
                </div>
                <p className="purchase-note">
                  Create your account using the email address you will use at checkout.
                  After Stripe confirms payment, credits are added to that LedgerLift account.
                </p>
              </div>
            )}
          </div>
        )}

        {purchaseNotice && <p className="success" role="status">{purchaseNotice}</p>}
        {authMessage && <p>{authMessage}</p>}
      </section>

      {deleteAccountMode && (
        <section className="panel" aria-labelledby="delete-account-heading">
          <h2 id="delete-account-heading">Delete your LedgerLift account</h2>
          <p>
            Account deletion permanently removes your LedgerLift sign-in and associated conversion
            credits and transaction records held in the app database. It cannot be undone.
          </p>
          {user ? (
            <>
              <p>Signed in as: <strong>{user.email}</strong></p>
              <button type="button" onClick={deleteAccount} disabled={deleteBusy}>
                {deleteBusy ? "Deleting account..." : "Permanently delete my account"}
              </button>
            </>
          ) : (
            <p>
              To continue, enter your LedgerLift email address in the Customer account section above
              and open the sign-in link on this device. This page will return to the deletion request.
            </p>
          )}
          {deleteError && <p className="error" role="alert">{deleteError}</p>}
        </section>
      )}

      <section className="panel">
        <h2>PDF to Excel</h2>
        <p>Choose a PDF invoice to extract its details.</p>
        <p className="purchase-note">
          Your PDF is processed in your browser rather than uploaded to LedgerLift.
          Review the extracted fields against your original invoice before downloading.
        </p>

        <label className="field-label" htmlFor="invoice-pdf">Choose a PDF invoice</label>
        <input
          id="invoice-pdf"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => {
            setFile(event.target.files?.[0] || null);
            setData(null);
            setDownloadRequestId(null);
            setError("");
          }}
        />

        {file && <p>Selected: {file.name}</p>}

        <button onClick={convert} disabled={!file || loading || !user || creditsLoading || (credits ?? 0) < 1}>
          {loading ? "Converting..." : "Convert invoice"}
        </button>

        {error && <p className="error">{error}</p>}

        {data && (
          <div className="results">
            <h2>Extracted invoice details</h2>
            <p>Invoice number: {data.invoiceNumber}</p>
            <p>Date: {data.invoiceDate}</p>
            <p>Supplier: {data.supplier}</p>
            <p>Total: {data.currency} {data.total}</p>

            <button onClick={downloadExcel} disabled={downloadBusy || creditsLoading || (credits ?? 0) < 1 || !downloadRequestId}>
              Download Excel file
            </button>
          </div>
        )}
      </section>

      <section className="panel seo-panel" aria-labelledby="invoice-converter-guide">
        <h2 id="invoice-converter-guide">Convert PDF invoices into Excel without manual retyping</h2>
        <p>LedgerLift is a PDF invoice to Excel converter designed to help small businesses, sole traders and bookkeepers turn invoice documents into spreadsheet rows. It extracts five key fields: invoice number, invoice date, supplier, total and currency.</p>
        <h3>How the PDF invoice converter works</h3>
        <ol>
          <li>Sign in to your LedgerLift account.</li>
          <li>Choose a PDF invoice from your device.</li>
          <li>Start the conversion and review the extracted details.</li>
          <li>Download the Excel spreadsheet when the information looks right.</li>
        </ol>
        <h3>Can LedgerLift read scanned invoice PDFs?</h3>
        <p>LedgerLift includes an OCR option for PDFs with little or no selectable text. OCR can misread faint scans, small print or similar characters, so always compare the invoice number, date and total with the original document.</p>
        <h3>Useful invoice conversion guides</h3>
        <ul>
          <li><a href="/guides/pdf-invoice-to-excel.html">How to convert a PDF invoice to Excel</a></li>
          <li><a href="/guides/invoice-data-extraction-from-pdf.html">Invoice data extraction from PDF</a></li>
          <li><a href="/guides/scanned-invoice-pdf-to-excel.html">How OCR works with scanned invoice PDFs</a></li>
          <li><a href="/guides/invoice-register-excel-from-pdf.html">How to build an invoice register in Excel from PDF invoices</a></li>
          <li><a href="/guides/pdf-invoice-conversion-demo.html">See an illustrative PDF invoice to Excel demo</a></li>
        </ul>
        <p className="purchase-note">Invoice layouts vary and extraction is not guaranteed to be perfect. Review every field before using the spreadsheet in your bookkeeping process. LedgerLift is a document-conversion tool, not accounting or tax advice.</p>
      </section>

      <footer>
        LedgerLift · PDF invoice conversion
        <span aria-hidden="true"> · </span>
        <a href="/guides/pdf-invoice-to-excel.html">PDF to Excel guide</a>
        <span aria-hidden="true"> · </span>
        <a href="/guides/scanned-invoice-pdf-to-excel.html">Scanned invoice guide</a>
        <span aria-hidden="true"> · </span>
        <a href="/guides/invoice-register-excel-from-pdf.html">Invoice register guide</a>
        <span aria-hidden="true"> · </span>
        <a href="/guides/pdf-invoice-conversion-demo.html">Conversion demo</a>
        <span aria-hidden="true"> · </span>
        <a href="/privacy-policy.html">Privacy policy</a>
        <span aria-hidden="true"> · </span>
        <a href="/terms-of-use.html">Terms</a>
        <span aria-hidden="true"> · </span>
        <a href="/delete-account.html">Delete account</a>
      </footer>
    </main>
  );
}
