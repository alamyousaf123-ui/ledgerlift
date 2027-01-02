import { lazy, Suspense, useEffect, useState } from "react";
import { createClient, type User } from "@supabase/supabase-js";
const PdfQuickTools = lazy(() => import("./PdfQuickTools"));
const ImagePdfTools = lazy(() => import("./ImagePdfTools"));
const PdfOrganizeMetadata = lazy(() => import("./PdfOrganizeMetadata"));
const PdfCropTool = lazy(() => import("./PdfCropTool"));
const PdfFormsTool = lazy(() => import("./PdfFormsTool"));
const PdfAnnotateTool = lazy(() => import("./PdfAnnotateTool"));
const PdfReaderTool = lazy(() => import("./PdfReaderTool"));
const PdfExportTools = lazy(() => import("./PdfExportTools"));
const PdfOcrTool = lazy(() => import("./PdfOcrTool"));
const PdfOptimizeTool = lazy(() => import("./PdfOptimizeTool"));
const PdfCompressTool = lazy(() => import("./PdfCompressTool"));
const PdfSignTool = lazy(() => import("./PdfSignTool"));
const PdfMarkupTool = lazy(() => import("./PdfMarkupTool"));
const TextToPdfTool = lazy(() => import("./TextToPdfTool"));
const SpreadsheetToPdfTool = lazy(() => import("./SpreadsheetToPdfTool"));
const InvoiceRegisterTool = lazy(() => import("./InvoiceRegisterTool"));
const BankStatementTool = lazy(() => import("./BankStatementTool"));
const ReceiptExtractorTool = lazy(() => import("./ReceiptExtractorTool"));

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

  // Only attach the GA client ID when the visitor has explicitly accepted
  // analytics cookies. Stripe returns this value in client_reference_id.
  try {
    const consent = localStorage.getItem("ledgerlift_analytics_consent_v1");
    const consentAt = Number(localStorage.getItem("ledgerlift_analytics_consent_at") || 0);
    const consentIsCurrent =
      consent === "granted" &&
      consentAt > 0 &&
      Date.now() - consentAt <= 180 * 24 * 60 * 60 * 1000;
    if (consentIsCurrent) {
      const gaCookie = document.cookie
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("_ga="));
      const cookieValue = gaCookie ? decodeURIComponent(gaCookie.slice(4)) : "";
      const cookieParts = cookieValue.split(".");
      const clientId = cookieParts.length >= 4 ? cookieParts.slice(2).join(".") : "";
      if (/^\d+\.\d+$/.test(clientId)) {
        url.searchParams.set("client_reference_id", clientId);
      }
    }
  } catch {
    // Analytics attribution is optional; checkout must still work without it.
  }

  return url.toString();
}


function trackLedgerLiftEvent(eventName: string, params: Record<string, string | number> = {}) {
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag === "function") gtag("event", eventName, params);
}

function MainApp() {
  const [file, setFile] = useState<File | null>(null);
  const [toolSearch, setToolSearch] = useState("");
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [mergeBusy, setMergeBusy] = useState(false);
  const [mergeMessage, setMergeMessage] = useState("");
  const [splitFile, setSplitFile] = useState<File | null>(null);
  const [splitBusy, setSplitBusy] = useState(false);
  const [splitMessage, setSplitMessage] = useState("");
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [showInstallHelp, setShowInstallHelp] = useState(false);
  const [isInstalled, setIsInstalled] = useState(
    () => window.matchMedia("(display-mode: standalone)").matches
  );

  useEffect(() => {
    const handleInstallAvailable = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", handleInstallAvailable);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallAvailable);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  async function installLedgerLift() {
    if (!installPrompt) {
      setShowInstallHelp(true);
      return;
    }
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  }
  const [data, setData] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showAllTools, setShowAllTools] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [purchaseNotice] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("purchase") !== "success") return "";
    return "We've received your return from checkout. Your account balance below is the source of truth for any credits added. If it has not updated yet, tap Refresh balance in a moment.";
  });

  const [credits, setCredits] = useState<number | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [creditsError, setCreditsError] = useState("");
  const [balanceRefreshKey, setBalanceRefreshKey] = useState(0);
  const [subscriptionPlan, setSubscriptionPlan] = useState("free");
  const [subscriptionStatus, setSubscriptionStatus] = useState("inactive");
  const [subscriptionPeriodEnd, setSubscriptionPeriodEnd] = useState<string | null>(null);
  const [subscriptionBusy, setSubscriptionBusy] = useState(false);
  const [subscriptionMessage, setSubscriptionMessage] = useState("");
  const [monthlyUsage, setMonthlyUsage] = useState<number | null>(null);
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

  useEffect(() => {
    let cancelled = false;
    async function loadEntitlement() {
      if (!supabase || !user) {
        setSubscriptionPlan("free"); setSubscriptionStatus("inactive"); setSubscriptionPeriodEnd(null); setMonthlyUsage(null);
        return;
      }
      const { data: entitlement, error: entitlementError } = await supabase
        .from("ledgerlift_entitlements")
        .select("plan,subscription_status,current_period_start,current_period_end")
        .eq("user_id", user.id)
        .maybeSingle();
      if (entitlementError) throw entitlementError;

      const isPaidPlan =
        (entitlement?.plan === "pro" || entitlement?.plan === "business") &&
        (entitlement?.subscription_status === "active" || entitlement?.subscription_status === "trialing") &&
        Boolean(entitlement?.current_period_start && entitlement?.current_period_end);
      const usageQuery = supabase
        .from("ledgerlift_usage_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id);
      if (isPaidPlan) {
        usageQuery
          .gte("created_at", entitlement!.current_period_start!)
          .lt("created_at", entitlement!.current_period_end!);
      } else {
        const todayUtc = new Date();
        todayUtc.setUTCHours(0, 0, 0, 0);
        usageQuery.gte("usage_day", todayUtc.toISOString().slice(0, 10));
      }
      const { count, error: usageError } = await usageQuery;
      if (usageError) throw usageError;

      if (!cancelled) {
        setSubscriptionPlan(isPaidPlan ? entitlement!.plan : "free");
        setSubscriptionStatus(entitlement?.subscription_status || "inactive");
        setSubscriptionPeriodEnd(entitlement?.current_period_end || null);
        setMonthlyUsage(count ?? 0);
      }
    }
    loadEntitlement();
    return () => { cancelled = true; };
  }, [user, balanceRefreshKey]);

  async function startSubscription(plan: "pro" | "business") {
    if (!supabase || !user) { setSubscriptionMessage("Please sign in first."); return; }
    setSubscriptionBusy(true); setSubscriptionMessage("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch("/api/create-subscription-checkout", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan }),
      });
      const result = await response.json();
      if (!response.ok || !result.url) throw new Error(result.error || "Unable to open checkout.");
      window.location.assign(result.url);
    } catch (err) {
      setSubscriptionMessage(err instanceof Error ? err.message : "Unable to start subscription.");
      setSubscriptionBusy(false);
    }
  }

  async function manageSubscription() {
    if (!supabase || !user) return;
    setSubscriptionBusy(true); setSubscriptionMessage("");
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Please sign in again.");
      const response = await fetch("/api/create-billing-portal", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      });
      const result = await response.json();
      if (!response.ok || !result.url) throw new Error(result.error || "Unable to open subscription management.");
      window.location.assign(result.url);
    } catch (err) {
      setSubscriptionMessage(err instanceof Error ? err.message : "Unable to open subscription management.");
      setSubscriptionBusy(false);
    }
  }

  async function consumeRegisterCredit() {
    if (!user || !supabase) {
      throw new Error("Please sign in and use a conversion credit to download the bulk invoice register.");
    }
    if (credits === null || credits < 1) {
      throw new Error("You need at least 1 conversion credit. Choose a one-off credit pack above.");
    }
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) {
      throw new Error("Your login session has expired. Please sign in again.");
    }
    const response = await fetch("/api/consume-credit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${sessionData.session.access_token}`,
      },
      body: JSON.stringify({ requestId: crypto.randomUUID() }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      if (typeof result.balance === "number") setCredits(result.balance);
      throw new Error(result.error || "We couldn't use your credit. Please try again.");
    }
    setCredits(Number(result.balance));
  }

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

  async function authorizeToolUsage(requestId: string) {
    if (!supabase || !user) throw new Error("Please sign in to use LedgerLift tools. Your account includes two free conversions per day.");
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session?.access_token) throw new Error("Your login session has expired. Please sign in again.");
    const token = sessionData.session.access_token;

    // Match invoice export: spend a purchased credit first, then fall back to
    // the included free or subscription allowance when no purchased credits remain.
    const { data: balanceData, error: balanceError } = await supabase
      .from("credit_balances")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle();
    if (balanceError) throw new Error("We couldn't check your conversion credits. Please try again.");
    const currentCredits = Number(balanceData?.balance ?? 0);

    const response = await fetch(currentCredits > 0 ? "/api/consume-credit" : "/api/consume-allowance", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ requestId }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      if (typeof result.balance === "number") setCredits(result.balance);
      throw new Error(result.error || "Your conversion allowance is unavailable.");
    }
    if (currentCredits > 0 && typeof result.balance === "number") setCredits(result.balance);
    setBalanceRefreshKey((current) => current + 1);
  }

  async function mergePdfs() {
    if (mergeFiles.length < 2 || mergeBusy) return;
    setMergeBusy(true);
    setMergeMessage("");
    try {
      const { PDFDocument } = await import("pdf-lib");
      const merged = await PDFDocument.create();
      for (const fileToMerge of mergeFiles) {
        const bytes = await fileToMerge.arrayBuffer();
        const source = await PDFDocument.load(bytes);
        const pages = await merged.copyPages(source, source.getPageIndices());
        pages.forEach((page) => merged.addPage(page));
      }
      const output = await merged.save();
      await authorizeToolUsage(crypto.randomUUID());
      const safeBytes = new Uint8Array(output.byteLength);
      safeBytes.set(output);
      const blob = new Blob([safeBytes.buffer], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "LedgerLift-merged.pdf";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMergeMessage("Your PDFs have been merged and downloaded.");
      trackLedgerLiftEvent("pdf_merge_completed", { file_count: mergeFiles.length });
    } catch {
      setMergeMessage("We couldn't merge these files. Check that each file is a valid, unencrypted PDF and try again.");
    } finally {
      setMergeBusy(false);
    }
  }

  async function splitPdf() {
    if (!splitFile || splitBusy) return;
    setSplitBusy(true);
    setSplitMessage("");
    try {
      const [{ PDFDocument }, JSZipModule] = await Promise.all([import("pdf-lib"), import("jszip")]);
      const JSZip = JSZipModule.default;
      const source = await PDFDocument.load(await splitFile.arrayBuffer());
      const pageCount = source.getPageCount();
      if (pageCount < 2) {
        setSplitMessage("This PDF has only one page, so there is nothing to split.");
        return;
      }
      const zip = new JSZip();
      for (let index = 0; index < pageCount; index += 1) {
        const part = await PDFDocument.create();
        const [page] = await part.copyPages(source, [index]);
        part.addPage(page);
        const bytes = await part.save();
        const safeBytes = new Uint8Array(bytes.byteLength);
        safeBytes.set(bytes);
        zip.file(`page-${String(index + 1).padStart(3, "0")}.pdf`, safeBytes);
      }
      const archive = await zip.generateAsync({ type: "blob" });
      await authorizeToolUsage(crypto.randomUUID());
      const url = URL.createObjectURL(archive);
      const link = document.createElement("a");
      link.href = url;
      link.download = "LedgerLift-split-pages.zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSplitMessage(`Done — ${pageCount} individual PDF pages are in your ZIP file.`);
      trackLedgerLiftEvent("pdf_split_completed", { page_count: pageCount });
    } catch {
      setSplitMessage("We couldn't split this file. Check that it is a valid, unencrypted PDF and try again.");
    } finally {
      setSplitBusy(false);
    }
  }

  async function convert() {
    if (!file) return;

    setLoading(true);
    setError("");
    setData(null);

    try {
      const { extractInvoice } = await import("./extract");
      const result = await extractInvoice(file);
      setData(result);
      trackLedgerLiftEvent("invoice_conversion_completed", { file_type: "pdf" });
      setDownloadRequestId(crypto.randomUUID());
    } catch {
      setError("We couldn't read this PDF. Please try another invoice.");
    } finally {
      setLoading(false);
    }
  }

  async function downloadExcel() {
    if (!data || downloadBusy) return;
    const requestId = downloadRequestId || crypto.randomUUID();

    setDownloadBusy(true);
    setError("");

    try {
      const XLSX = await import("xlsx");
      const worksheet = XLSX.utils.json_to_sheet([data]);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Invoice");

      // Build the file before charging a paid credit, so an XLSX generation
      // failure cannot consume a credit without producing a downloadable file.
      const excelBytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const excelBlob = new Blob([excelBytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const downloadExcelFile = () => {
        const url = URL.createObjectURL(excelBlob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "LedgerLift-invoice.xlsx";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      };

      // Usage is tied to the authenticated account, never browser storage.
      if (!user || !supabase) {
        throw new Error("Please sign in to use your two free daily conversions.");
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError || !sessionData.session?.access_token) {
        throw new Error("Your login session has expired. Please sign in again.");
      }

      // Read the latest balance at click time. The download button must not
      // depend on the background balance-loading state on mobile browsers.
      const { data: balanceData, error: balanceError } = await supabase
        .from("credit_balances")
        .select("balance")
        .eq("user_id", user.id)
        .maybeSingle();
      if (balanceError) throw balanceError;
      const currentCredits = Number(balanceData?.balance ?? 0);
      setCredits(currentCredits);

      // Purchased one-off credits remain usable. Otherwise use the server-controlled
      // free/paid-plan allowance. Both endpoints are idempotent for this request ID.
      if (currentCredits > 0) {
        const response = await fetch("/api/consume-credit", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ requestId }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          if (typeof result.balance === "number") setCredits(result.balance);
          throw new Error(result.error || "We couldn't use your credit. Please try again.");
        }
        setCredits(Number(result.balance));
      } else {
        const response = await fetch("/api/consume-allowance", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${sessionData.session.access_token}`,
          },
          body: JSON.stringify({ requestId }),
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.error || "Your conversion allowance is unavailable.");
        }
        setAuthMessage(`Usage today/month: ${result.used} of ${result.limit} included conversions.`);
      }

      downloadExcelFile();
      // Keep this request ID so downloading the same conversion again is idempotent.
    } catch (err) {
      setError(err instanceof Error ? err.message : "The Excel file could not be downloaded.");
    } finally {
      setDownloadBusy(false);
    }
  }

  return (
    <main className="app">


      <nav className="site-nav" aria-label="Main navigation">
        <a className="nav-brand" href="#top" aria-label="LedgerLift home">Ledger<span>Lift</span></a>
        <div className="nav-links">
          <a href="#all-tools">Tools</a>
          <a href="#business-workspace-title">Business documents</a>
          <a href="#landing-pricing-title">Pricing</a>
          <a href="#customer-account">Account</a>
        </div>
        <a className="nav-cta" href="#all-tools">Find a tool</a>
      </nav>

      <section className="hero-search hero-split" id="top">
        <div className="hero-copy">
          <p className="eyebrow">THE SMARTER WAY TO HANDLE PAPERWORK</p>
          <h1>Less paperwork. More time for your business.</h1>
          <p>Convert, organise and improve PDFs in one simple workspace. Turn invoices and receipts into useful spreadsheets, and find the right document tool without the hassle.</p>
          <div className="hero-actions">
            <a className="hero-primary" href="#all-tools">Explore all PDF tools</a>
            <a className="hero-secondary" href="#business-documents">Explore business tools</a>
          </div>
          <label className="tool-search-label" htmlFor="tool-search">Find the tool you need</label>
          <div className="tool-search-box">
            <span aria-hidden="true">⌕</span>
            <input id="tool-search" type="search" value={toolSearch} onChange={(event) => setToolSearch(event.target.value)} placeholder="Search tools, e.g. merge PDF, invoice to Excel..." autoComplete="off" />
            {toolSearch && <button type="button" className="clear-search" onClick={() => setToolSearch("")} aria-label="Clear search">×</button>}
          </div>
          <div className="hero-trust">
            <span>✓ First invoice export free</span><span>✓ No monthly subscription</span><span>✓ Files processed in your browser for supported tools</span>
          </div>
        </div>
        <div className="hero-preview" aria-label="Illustration of an invoice being converted into a spreadsheet">
          <div className="preview-topline"><span className="preview-dot"></span><span>DOCUMENT WORKFLOW</span><span className="preview-status">Ready</span></div>
          <div className="preview-flow">
            <div className="preview-file preview-pdf"><span className="file-symbol">PDF</span><strong>Invoice</strong><small>Northstar Supplies</small></div>
            <div className="preview-arrow" aria-hidden="true">→</div>
            <div className="preview-file preview-xls"><span className="file-symbol">XLS</span><strong>Spreadsheet</strong><small>Invoice data</small></div>
          </div>
          <div className="preview-data"><div><span>Invoice number</span><strong>INV-1048</strong></div><div><span>Supplier</span><strong>Northstar Supplies</strong></div><div><span>Total</span><strong>£1,250.00</strong></div></div>
          <p className="preview-footnote">A clearer way from document to data.</p>
        </div>
      </section>

      <section className="tool-directory" id="all-tools" aria-labelledby="tool-directory-title">
        <div className="directory-heading">
          <div><p className="eyebrow">EXPLORE LEDGERLIFT</p><h2 id="tool-directory-title">Find the right tool for the job</h2><p>Pick a tool below to jump straight to it. Search matches tool names and common tasks.</p></div>
          <a href="#landing-pricing-title" className="directory-pricing-link">View pricing →</a>
        </div>
        {(() => {
          const tools = [
            {name:"PDF to Excel",desc:"Extract invoice details into a spreadsheet.",href:"#invoice-tool",category:"Popular",keywords:"invoice convert excel xlsx spreadsheet data extraction"},
            {name:"Bulk invoice register",desc:"Extract multiple PDF invoices into one Excel register.",href:"#invoice-register-tool",category:"Popular",keywords:"bulk invoice register accounts payable bookkeeping supplier finance batch VAT"},
            {name:"Bank statement to Excel",desc:"Organise bank transactions into a reviewable spreadsheet.",href:"#bank-statement-tool",category:"Popular",keywords:"bank statement csv excel transactions money in out reconciliation"},
            {name:"Receipt and expense extraction",desc:"Extract receipt details into an expense register.",href:"#receipt-extractor-tool",category:"Popular",keywords:"receipt expense OCR merchant supplier date total batch"},
            {name:"Merge PDF",desc:"Combine multiple PDFs into one file.",href:"#merge-pdf-tool",category:"Popular",keywords:"join combine merge documents"},
            {name:"Split PDF",desc:"Separate a PDF into individual pages.",href:"#split-pdf-tool",category:"Popular",keywords:"separate divide pages extract"},
            {name:"PDF to Word, PowerPoint and more",desc:"Export PDF text to DOCX, PPTX, TXT, CSV, HTML or RTF.",href:"#pdf-export-tools",category:"Convert",keywords:"word docx powerpoint pptx text csv html rtf"},
            {name:"Excel or CSV to PDF",desc:"Turn a spreadsheet worksheet into a PDF.",href:"#spreadsheet-to-pdf-tool",category:"Convert",keywords:"xlsx xls csv spreadsheet pdf"},
            {name:"Text or CSV to PDF",desc:"Create a paginated PDF from text or CSV.",href:"#text-to-pdf-tool",category:"Convert",keywords:"txt csv text document pdf"},
            {name:"Images to PDF and PDF to images",desc:"Convert images into a PDF or export PDF pages as JPG/PNG.",href:"#image-conversion-tools",category:"Convert",keywords:"jpg jpeg png webp gif bmp avif image photo"},
            {name:"OCR scanned PDF",desc:"Recognise text in scanned PDF pages.",href:"#pdf-ocr-tool",category:"Convert",keywords:"ocr scan scanned recognise text"},
            {name:"Rotate, extract, delete and watermark pages",desc:"Make quick changes to selected PDF pages.",href:"#pdf-page-tools",category:"Organise",keywords:"rotate remove delete extract watermark page number"},
            {name:"Reorder PDF pages",desc:"Change the order of pages in a PDF.",href:"#organise-pdf-tool",category:"Organise",keywords:"reorder arrange move pages"},
            {name:"Crop PDF",desc:"Trim page edges and margins.",href:"#crop-pdf-tool",category:"Organise",keywords:"crop trim margins"},
            {name:"Edit PDF metadata",desc:"Update title, author, subject and keywords.",href:"#pdf-metadata-tool",category:"Organise",keywords:"metadata title author subject keywords"},
            {name:"Read and preview PDF",desc:"Open and browse PDF pages in your browser.",href:"#pdf-reader-tool",category:"Edit",keywords:"read view preview open"},
            {name:"Fill PDF forms",desc:"Complete supported form fields and checkboxes.",href:"#pdf-form-filler",category:"Edit",keywords:"fill form fields checkbox"},
            {name:"Annotate PDF",desc:"Add text annotations to a PDF.",href:"#pdf-annotate-tool",category:"Edit",keywords:"comment note annotation text"},
            {name:"Highlight and mark up PDF",desc:"Add highlights, lines and visual shapes.",href:"#pdf-markup-tool",category:"Edit",keywords:"highlight underline strike markup draw"},
            {name:"Compress PDF",desc:"Reduce file size by recompressing page images; creates a visual-only copy.",href:"#pdf-compress-tool",category:"Edit",keywords:"compress reduce size smaller downsample image"},
            {name:"Optimise PDF",desc:"Re-save PDF structure; this is not image compression.",href:"#pdf-optimise",category:"Edit",keywords:"optimise optimize object streams structure"},
            {name:"Sign PDF",desc:"Add a drawn signature to a selected page.",href:"#pdf-sign-tool",category:"Edit",keywords:"sign signature e-sign electronic signing"}
          ];
          const q = toolSearch.trim().toLowerCase();
          const matching = tools.filter(tool => !q || (tool.name+" "+tool.desc+" "+tool.keywords+" "+tool.category).toLowerCase().includes(q));
          const visible = q || showAllTools ? matching : matching.filter(tool => tool.category === "Popular");
          const groups = ["Popular","Finance","Convert","Organise","Edit"];
          return <div className="tool-directory-results" aria-live="polite">
            {groups.map(group => {
              const matches = visible.filter(tool => tool.category === group);
              if (!matches.length) return null;
              return <div className="tool-category" key={group}>
                <h3>{group === "Popular" ? "Popular tools" : group === "Organise" ? "Organise pages and files" : group === "Edit" ? "Edit and improve PDFs" : "Convert files"}</h3>
                <div className="tool-card-grid">{matches.map(tool => <a className="tool-card" href={tool.href} key={tool.name}>
                  <span className="tool-card-icon" aria-hidden="true">{group === "Popular" ? "✦" : group === "Convert" ? "⇄" : group === "Organise" ? "▤" : "✎"}</span>
                  <span className="tool-card-copy"><strong>{tool.name}</strong><small>{tool.desc}</small></span>
                  <span className="tool-card-arrow" aria-hidden="true">↗</span>
                </a>)}</div>
              </div>;
            })}
            {visible.length === 0 && <div className="no-tool-results"><strong>No matching tool found.</strong><p>Try a different word, such as “convert”, “rotate”, “image” or “Excel”.</p><button type="button" onClick={() => setToolSearch("")}>Show all tools</button></div>}
            <p className="tool-result-count">{q ? `${visible.length} matching ${visible.length === 1 ? "tool" : "tools"}` : showAllTools ? `${visible.length} tools available` : `Showing ${visible.length} popular tools`}</p>
            {!q && <button type="button" className="directory-toggle" onClick={() => setShowAllTools(current => !current)}>{showAllTools ? "Show popular tools only" : "Explore all tools"}</button>}
          </div>;
        })()}
      </section>

      <section className="showcase-video" aria-labelledby="showcase-video-title">
        <div className="showcase-video-copy">
          <p className="eyebrow">SEE HOW IT WORKS</p>
          <h2 id="showcase-video-title">Watch LedgerLift in action</h2>
          <p>See how LedgerLift helps turn everyday documents into useful, organised files — quickly and simply.</p>
        </div>
        <div className="showcase-video-frame">
          <video controls playsInline preload="metadata" aria-label="LedgerLift product demonstration with voiceover">
            <source src="/ledgerlift-demo.mp4" type="video/mp4" />
            Your browser does not support HTML video.
          </video>
          <p className="showcase-video-note">Use the player controls to hear the voiceover. Sound is off until you press play.</p>
        </div>
      </section>


      <section className="business-workspace" id="business-documents" aria-labelledby="business-workspace-title">
        <div className="business-workspace-heading">
          <p className="eyebrow">MORE THAN PDF CONVERSION</p>
          <h2 id="business-workspace-title">Your everyday business document workspace</h2>
          <p>Bring routine finance paperwork together with practical tools for invoices, receipts and bank statements.</p>
        </div>
        <div className="business-feature-grid">
          <a href="#invoice-register-tool"><span aria-hidden="true">▦</span><strong>Invoice register</strong><small>Turn batches of PDF invoices into one reviewable Excel register.</small></a>
          <a href="#receipt-extractor-tool"><span aria-hidden="true">▤</span><strong>Receipt and expenses</strong><small>Collect key receipt details into a spreadsheet for checking.</small></a>
          <a href="#bank-statement-tool"><span aria-hidden="true">⇄</span><strong>Bank statements</strong><small>Organise supported CSV and spreadsheet transactions.</small></a>
        </div>
      </section>

      <section className="why-ledgerlift" aria-labelledby="why-ledgerlift-title">
        <p className="eyebrow">SIMPLE BY DESIGN</p>
        <h2 id="why-ledgerlift-title">A simpler way to work with everyday documents</h2>
        <div className="why-grid">
          <div><strong>Easy to use</strong><p>Choose a tool, add your file and follow the clear steps.</p></div>
          <div><strong>Privacy-minded</strong><p>Supported tools process files in your browser. Check each tool's description for its processing method.</p></div>
          <div><strong>Flexible pricing</strong><p>Try an invoice export free, then use one-off credit packs. Monthly plans and one-off credit packs available.</p></div>
        </div>
      </section>

      {purchasesEnabled && (
        <section className="landing-pricing" aria-labelledby="landing-pricing-title">
          <div><p className="eyebrow">SIMPLE ONE-OFF PRICING</p><h2 id="landing-pricing-title">Choose a plan that fits your document workload</h2><p>Start free with 2 conversions per day. Upgrade for 200 or 500 conversions per month. One-off credit packs remain available. LedgerLift is not VAT registered, so no VAT is added to these prices.</p></div>
          <div className="landing-price-grid">
            <a href="#customer-account" className="landing-price-card"><span>1 conversion</span><strong>£2.99</strong><small>One-off payment</small></a>
            <a href="#customer-account" className="landing-price-card popular"><span>10 conversions</span><strong>£9.99</strong><small>One-off payment · Best value</small></a>
            <a href="#customer-account" className="landing-price-card"><span>30 conversions</span><strong>£24.99</strong><small>One-off payment</small></a>
            <a href="#customer-account" className="landing-price-card"><span>LedgerLift Pro</span><strong>£8.99/month</strong><small>200 conversions each month</small></a>
            <a href="#customer-account" className="landing-price-card"><span>LedgerLift Business</span><strong>£19.99/month</strong><small>500 conversions each month</small></a>
          </div>
          <a className="landing-pricing-cta" href="#customer-account">Sign in or create an account to choose a plan</a>
        </section>
      )}

      {!isInstalled && (
        <section className="optional-panel install-section">
          <h2>Use LedgerLift like an app</h2>
          <p>Add LedgerLift to your phone’s home screen for quick access. An internet connection is still needed for the online service.</p>
          <button type="button" onClick={installLedgerLift}>Install LedgerLift</button>
          {showInstallHelp && !installPrompt && (
            <p className="install-note" role="status">In Android Chrome, tap the three dots (⋮), then choose “Install app” or “Add to Home screen” if shown.</p>
          )}
        </section>
      )}

      <section className="panel tool-panel" id="invoice-tool">
        <div className="tool-heading">
          <span className="pdf-icon" aria-hidden="true">
            <svg viewBox="0 0 48 56" role="img" focusable="false">
              <path d="M8 2h21l11 11v37a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="#fee2e2" stroke="#dc2626" strokeWidth="2"/>
              <path d="M29 2v11h11" fill="none" stroke="#dc2626" strokeWidth="2"/>
              <path d="M11 32h26v12H11z" rx="2" fill="#dc2626"/>
              <text x="24" y="41" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">PDF</text>
            </svg>
          </span>
          <div><h2>PDF to Excel</h2><p className="tool-subtitle">Upload your invoice and turn it into an Excel spreadsheet.</p></div>
        </div>
        <p>Choose a PDF invoice to preview the invoice number, date, supplier, total and currency. Sign in to get two free conversions each day. No payment card is required.</p>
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
            const selectedFile = event.target.files?.[0] || null;
            setFile(selectedFile);
            if (selectedFile) trackLedgerLiftEvent("invoice_file_selected", { file_type: "pdf" });
            setData(null);
            setDownloadRequestId(null);
            setError("");
          }}
        />

        {file && <p>Selected: {file.name}</p>}

        <button onClick={convert} disabled={!file || loading}>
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

            <button onClick={downloadExcel} disabled={downloadBusy}>
              Download Excel file
            </button>
          </div>
        )}
      </section>

      <section className="panel merge-panel" id="merge-pdf-tool">
        <div className="tool-heading">
          <span className="pdf-icon" aria-hidden="true">
            <svg viewBox="0 0 48 56" role="img" focusable="false">
              <path d="M8 2h21l11 11v37a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="#fee2e2" stroke="#dc2626" strokeWidth="2"/>
              <path d="M29 2v11h11" fill="none" stroke="#dc2626" strokeWidth="2"/>
              <path d="M11 32h26v12H11z" fill="#dc2626"/>
              <text x="24" y="41" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">PDF</text>
            </svg>
          </span>
          <div><h2>Merge PDF</h2><p className="tool-subtitle">Combine multiple PDF files into one document.</p></div>
        </div>
        <p>Select at least two PDFs. They will be combined in the order you select them. Files are processed in your browser.</p>
        <label className="field-label" htmlFor="merge-pdf-files">Choose PDF files</label>
        <input
          id="merge-pdf-files"
          type="file"
          accept="application/pdf,.pdf"
          multiple
          onChange={(event) => {
            setMergeFiles(Array.from(event.target.files ?? []));
            setMergeMessage("");
          }}
        />
        {mergeFiles.length > 0 && <p>{mergeFiles.length} PDF file(s) selected.</p>}
        <button type="button" onClick={mergePdfs} disabled={mergeBusy || mergeFiles.length < 2}>
          {mergeBusy ? "Merging PDFs..." : "Merge and download PDF"}
        </button>
        {mergeMessage && <p className="success" role="status">{mergeMessage}</p>}
      </section>

      <section className="panel split-panel" id="split-pdf-tool">
        <div className="tool-heading">
          <span className="pdf-icon" aria-hidden="true">
            <svg viewBox="0 0 48 56" role="img" focusable="false">
              <path d="M8 2h21l11 11v37a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="#fee2e2" stroke="#dc2626" strokeWidth="2"/>
              <path d="M29 2v11h11" fill="none" stroke="#dc2626" strokeWidth="2"/>
              <path d="M11 32h26v12H11z" fill="#dc2626"/>
              <text x="24" y="41" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff">PDF</text>
            </svg>
          </span>
          <div><h2>Split PDF</h2><p className="tool-subtitle">Turn a multi-page PDF into separate page files.</p></div>
        </div>
        <p>Choose a PDF with two or more pages. LedgerLift will create one PDF per page and package them into a ZIP file. Processing happens in your browser.</p>
        <label className="field-label" htmlFor="split-pdf-file">Choose a PDF to split</label>
        <input
          id="split-pdf-file"
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => {
            setSplitFile(event.target.files?.[0] ?? null);
            setSplitMessage("");
          }}
        />
        {splitFile && <p>Selected: {splitFile.name}</p>}
        <button type="button" onClick={splitPdf} disabled={!splitFile || splitBusy}>
          {splitBusy ? "Splitting PDF..." : "Split into individual pages"}
        </button>
        {splitMessage && <p className="success" role="status">{splitMessage}</p>}
      </section>

      <Suspense fallback={<section className="panel" role="status">Loading PDF tools…</section>}>
        <PdfQuickTools />
        <ImagePdfTools />
        <PdfOrganizeMetadata />
        <PdfCropTool />
        <PdfFormsTool />
        <PdfAnnotateTool />
        <PdfReaderTool />
        <PdfExportTools />
        <PdfOcrTool />
        <PdfOptimizeTool />
        <PdfCompressTool />
        <PdfSignTool />
        <PdfMarkupTool />
        <TextToPdfTool />
        <SpreadsheetToPdfTool />
        <InvoiceRegisterTool onConsumeCredit={consumeRegisterCredit} />
        <BankStatementTool onConsumeCredit={consumeRegisterCredit} />
        <ReceiptExtractorTool onConsumeCredit={consumeRegisterCredit} />
      </Suspense>

      <details className="panel optional-panel account-panel" id="customer-account">
        <summary>Customer account · Sign in, credits and payments</summary>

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

            <section className="purchase-section" aria-labelledby="subscription-heading">
              <h3 id="subscription-heading">Your plan and monthly usage</h3>
              <p>Current plan: <strong>{subscriptionPlan === "pro" ? "Pro" : subscriptionPlan === "business" ? "Business" : "Free"}</strong> · Status: {subscriptionStatus}</p>
              {subscriptionPeriodEnd && <p>Current billing period ends: {new Date(subscriptionPeriodEnd).toLocaleDateString("en-GB")}</p>}
              <p>{subscriptionPlan === "free" ? "Free conversions used today" : "Conversions used this billing period"}: <strong>{monthlyUsage ?? "—"}</strong> {subscriptionPlan === "pro" ? "/ 200" : subscriptionPlan === "business" ? "/ 500" : "/ 2"}</p>
              {subscriptionPlan === "free" || (subscriptionStatus !== "active" && subscriptionStatus !== "trialing") ? (
                <div className="credit-pack-list">
                  <button type="button" className="purchase-button" onClick={() => startSubscription("pro")} disabled={subscriptionBusy}><span>LedgerLift Pro</span><strong>£8.99/month</strong><small>200 conversions per month</small></button>
                  <button type="button" className="purchase-button" onClick={() => startSubscription("business")} disabled={subscriptionBusy}><span>LedgerLift Business</span><strong>£19.99/month</strong><small>500 conversions per month</small></button>
                </div>
              ) : (
                <button type="button" onClick={manageSubscription} disabled={subscriptionBusy}>{subscriptionBusy ? "Opening..." : "Manage or cancel subscription"}</button>
              )}
              {subscriptionMessage && <p role="status">{subscriptionMessage}</p>}
              <p className="purchase-note">Monthly allowances apply to conversions recorded by LedgerLift. Subscription cancellation is available through secure Stripe billing management. No VAT is added because LedgerLift is not VAT registered.</p>
            </section>

            {purchasesEnabled ? (
              <div className="purchase-section">
                <h3>Buy conversion credits</h3>
                <p>One-off payments. One-off credit packs are also available. LedgerLift is not VAT registered, so no VAT is added to these prices.</p>
                <div className="credit-pack-list">
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.single, user.email ?? "")}
                    onClick={() => trackLedgerLiftEvent("begin_checkout", { pack: "single", value: 2.99, currency: "GBP" })}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>1 conversion</span>
                    <strong>£2.99</strong>
                  </a>
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.ten, user.email ?? "")}
                    onClick={() => trackLedgerLiftEvent("begin_checkout", { pack: "ten", value: 9.99, currency: "GBP" })}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>10 conversions</span>
                    <strong>£9.99</strong>
                  </a>
                  <a
                    className="purchase-button"
                    href={paymentLinkForCustomer(paymentLinks.thirty, user.email ?? "")}
                    onClick={() => trackLedgerLiftEvent("begin_checkout", { pack: "thirty", value: 24.99, currency: "GBP" })}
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
                <h3>Plans and one-off credits</h3>
                <p>Choose a monthly plan or a one-off credit pack after signing in.</p>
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
      </details>

      <details className="panel seo-panel optional-panel">
        <div className="seo-content">
        <summary id="invoice-converter-guide">How LedgerLift works and invoice conversion guides</summary>
        <p>LedgerLift is a PDF invoice to Excel converter designed to help small businesses, sole traders and bookkeepers turn invoice documents into spreadsheet rows. It extracts five key fields: invoice number, invoice date, supplier, total and currency.</p>
        <h3>How the PDF invoice converter works</h3>
        <ol>
          <li>Choose a PDF invoice from your device. Sign in to access your daily free conversion allowance.</li>
          <li>Preview the extracted invoice number, date, supplier, total and currency.</li>
          <li>Download your Excel file after your conversion has been authorised.</li>
          <li>Sign in to use two free conversions each day, or choose a one-off credit pack for additional conversions.</li>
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
        </div>
      </details>

      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand"><a className="nav-brand" href="#top">Ledger<span>Lift</span></a><p>Practical PDF and business document tools for everyday work.</p></div>
          <div className="footer-column"><strong>Explore</strong><a href="#all-tools">All tools</a><a href="#business-documents">Business documents</a><a href="#landing-pricing-title">Pricing</a><a href="#customer-account">Your account</a></div>
          <div className="footer-column"><strong>Guides</strong><a href="/guides/pdf-invoice-to-excel.html">PDF to Excel</a><a href="/guides/scanned-invoice-pdf-to-excel.html">Scanned invoices and OCR</a><a href="/guides/invoice-register-excel-from-pdf.html">Invoice register</a><a href="/guides/pdf-invoice-conversion-demo.html">Conversion demo</a></div>
          <div className="footer-column"><strong>Information</strong><a href="/privacy.html">Privacy and analytics</a><a href="/guides/invoice-data-extraction-from-pdf.html">Invoice data extraction</a></div>
        </div>
        <div className="footer-bottom"><span>© {new Date().getFullYear()} LedgerLift</span><span>Review extracted information against your original documents.</span></div>
      </footer>
    </main>
  );
}


import OwnerDashboard from "./OwnerDashboard";

export default function App() {
  if (window.location.pathname === "/owner-dashboard") return <OwnerDashboard />;
  return <MainApp />;
}
