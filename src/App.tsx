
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

const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : null;

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");

  const [credits, setCredits] = useState<number | null>(null);
  const [creditsLoading, setCreditsLoading] = useState(false);
  const [creditsError, setCreditsError] = useState("");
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
  }, [user]);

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
        <p>Turn your invoices into Excel spreadsheets.</p>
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
              onClick={() => setUser({ ...user })}
              disabled={creditsLoading}
            >
              Refresh balance
            </button>

            <button onClick={signOut} disabled={authBusy}>
              {authBusy ? "Signing out..." : "Sign out"}
            </button>
          </div>
        ) : (
          <div>
            <p>Sign in with your email to access your customer account.</p>

            <input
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
          </div>
        )}

        {authMessage && <p>{authMessage}</p>}
      </section>

      <section className="panel">
        <h2>PDF to Excel</h2>
        <p>Choose a PDF invoice to extract its details.</p>

        <input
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

      <footer>LedgerLift · Simple document conversion</footer>
    </main>
  );
}
