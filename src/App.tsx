import { useEffect, useState } from "react";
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

const GOOGLE_ANALYTICS_ID = "G-Z47TZR3MS6";
const ANALYTICS_CONSENT_KEY = "ledgerlift_analytics_consent";

type GoogleAnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

function enableGoogleAnalytics() {
  const analyticsWindow = window as unknown as GoogleAnalyticsWindow & Record<string, unknown>;
  if (analyticsWindow.gtag) {
    analyticsWindow[`ga-disable-${GOOGLE_ANALYTICS_ID}`] = false;
    return;
  }

  analyticsWindow.dataLayer = analyticsWindow.dataLayer || [];
  analyticsWindow.gtag = (...args: unknown[]) => {
    analyticsWindow.dataLayer?.push(args);
  };
  analyticsWindow[`ga-disable-${GOOGLE_ANALYTICS_ID}`] = false;
  analyticsWindow.gtag("js", new Date());
  analyticsWindow.gtag("config", GOOGLE_ANALYTICS_ID);

  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GOOGLE_ANALYTICS_ID}`;
  document.head.appendChild(script);
}

function disableGoogleAnalytics() {
  const analyticsWindow = window as unknown as GoogleAnalyticsWindow & Record<string, unknown>;
  analyticsWindow[`ga-disable-${GOOGLE_ANALYTICS_ID}`] = true;
  analyticsWindow.gtag?.("consent", "update", { analytics_storage: "denied" });

  document.cookie.split(";").forEach((cookie) => {
    const name = cookie.split("=")[0]?.trim();
    if (name === "_ga" || name?.startsWith("_ga_")) {
      document.cookie = `${name}=; Max-Age=0; path=/; SameSite=Lax`;
    }
  });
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
  const [showCookieNotice, setShowCookieNotice] = useState(false);

  useEffect(() => {
    try {
      const savedConsent = window.localStorage.getItem(ANALYTICS_CONSENT_KEY);
      if (savedConsent === "granted") {
        enableGoogleAnalytics();
      } else if (savedConsent !== "denied") {
        setShowCookieNotice(true);
      }
    } catch {
      setShowCookieNotice(true);
    }
  }, []);

  function chooseAnalyticsConsent(consent: "granted" | "denied") {
    try {
      window.localStorage.setItem(ANALYTICS_CONSENT_KEY, consent);
    } catch {
      // Keep the current choice for this page view if storage is unavailable.
    }

    if (consent === "granted") {
      enableGoogleAnalytics();
    } else {
      disableGoogleAnalytics();
    }
    setShowCookieNotice(false);
  }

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
        const { data, error } = await supabase
          .from("credit_balances")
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
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          emailRedirectTo: window.location.origin,
        },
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

      const response = await fetch("/api/consume-credit", {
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

            {purchasesEnabled ? (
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

            {purchasesEnabled && (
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
        <button
          className="cookie-settings-link"
          type="button"
          onClick={() => setShowCookieNotice(true)}
        >
          Cookie settings
        </button>
      </footer>

      {showCookieNotice && (
        <section className="cookie-consent" aria-label="Analytics cookie choice">
          <h2>Help us improve LedgerLift</h2>
          <p>
            LedgerLift uses Google Analytics to understand how visitors use this
            website. If you accept, Google Analytics cookies collect information
            such as pages viewed, interactions, and browser or device details.
            These statistics help us improve the site and are not needed to use
            the invoice converter.
          </p>
          <p className="cookie-consent-note">
            You can reject analytics and still use LedgerLift. You can change
            your choice at any time in Cookie settings. Read{" "}
            <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
              Google's Privacy Policy
            </a>.
          </p>
          <div className="cookie-consent-actions">
            <button type="button" className="cookie-reject" onClick={() => chooseAnalyticsConsent("denied")}>
              Reject analytics
            </button>
            <button type="button" className="cookie-accept" onClick={() => chooseAnalyticsConsent("granted")}>
              Accept analytics
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
