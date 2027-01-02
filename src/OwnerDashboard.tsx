import { useEffect, useState } from "react";
import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = url && key ? createClient(url, key) : null;

type DashboardData = {
  generatedAt: string;
  monthToDate: { recordedConversions: number; free: number; pro: number; business: number };
  customers: { accountsWithEntitlements: number; activePro: number; activeBusiness: number; activeSubscriptions: number };
  estimatedMonthlyRecurringRevenueGBP: string;
  outstandingOneOffCredits: number;
  creditTransactionsThisMonth: number;
  infrastructureCostGBP: number | null;
  infrastructureCostNote: string;
};

export default function OwnerDashboard() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<DashboardData | null>(null);

  async function loadDashboard() {
    if (!supabase) { setMessage("Account connection is unavailable."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: sessionData, error } = await supabase.auth.getSession();
      if (error) throw error;
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("Sign in with the LedgerLift owner account first.");
      const response = await fetch("/api/owner-usage-dashboard", { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to load dashboard.");
      setData(result);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Unable to load dashboard.");
    } finally { setBusy(false); }
  }

  async function signIn() {
    if (!supabase || !email.trim()) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: window.location.href } });
      if (error) throw error;
      setMessage("Login link sent. Open it on this device, then refresh this dashboard.");
    } catch (err) { setMessage(err instanceof Error ? err.message : "Unable to send login link."); }
    finally { setBusy(false); }
  }

  useEffect(() => { void loadDashboard(); }, []);

  const card: React.CSSProperties = { background: "#fff", border: "1px solid #dce5e3", borderRadius: 14, padding: 18, minWidth: 0 };
  const value: React.CSSProperties = { fontSize: 28, fontWeight: 750, color: "#102d35", margin: "8px 0 0" };

  return <main style={{ maxWidth: 980, margin: "0 auto", padding: "32px 18px", color: "#17343a", fontFamily: "inherit" }}>
    <a href="/" style={{ color: "#087f78" }}>← Back to LedgerLift</a>
    <h1 style={{ marginBottom: 4 }}>Owner dashboard</h1>
    <p style={{ color: "#587077" }}>Private usage, subscription and credit overview.</p>
    {!data && <section style={card}>
      <h2>Owner sign-in</h2>
      <label htmlFor="owner-email">LedgerLift owner email</label>
      <input id="owner-email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="Enter owner email" style={{ display: "block", width: "100%", maxWidth: 420, padding: 12, margin: "8px 0" }} />
      <button onClick={signIn} disabled={busy || !email.trim()} style={{ padding: "11px 18px" }}>Send secure login link</button>
      <button onClick={loadDashboard} disabled={busy} style={{ padding: "11px 18px", marginLeft: 8 }}>Refresh dashboard</button>
    </section>}
    {message && <p role="status" style={{ padding: 12, background: "#fff7e8", borderRadius: 8 }}>{message}</p>}
    {data && <>
      <p style={{ color: "#587077" }}>Updated {new Date(data.generatedAt).toLocaleString("en-GB")}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12 }}>
        <section style={card}><strong>Conversions this month</strong><p style={value}>{data.monthToDate.recordedConversions}</p><small>Free {data.monthToDate.free} · Pro {data.monthToDate.pro} · Business {data.monthToDate.business}</small></section>
        <section style={card}><strong>Estimated monthly recurring revenue</strong><p style={value}>£{data.estimatedMonthlyRecurringRevenueGBP}</p><small>Based on active plans at current list prices</small></section>
        <section style={card}><strong>Active Pro subscriptions</strong><p style={value}>{data.customers.activePro}</p></section>
        <section style={card}><strong>Active Business subscriptions</strong><p style={value}>{data.customers.activeBusiness}</p></section>
        <section style={card}><strong>Accounts with entitlements</strong><p style={value}>{data.customers.accountsWithEntitlements}</p></section>
        <section style={card}><strong>Outstanding one-off credits</strong><p style={value}>{data.outstandingOneOffCredits}</p></section>
        <section style={card}><strong>Credit transactions this month</strong><p style={value}>{data.creditTransactionsThisMonth}</p></section>
      </div>
      <section style={{ ...card, marginTop: 14 }}>
        <h2>Infrastructure costs</h2>
        <p>Not available from the application API. Check Vercel and Supabase billing dashboards for actual charges.</p>
        <small>{data.infrastructureCostNote}</small>
      </section>
      <button onClick={loadDashboard} disabled={busy} style={{ padding: "11px 18px", marginTop: 16 }}>{busy ? "Refreshing…" : "Refresh figures"}</button>
    </>}
  </main>;
}
