import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null;

/** Reserve one server-enforced conversion only after the output has been generated. */
export async function authorizeToolUsage(): Promise<void> {
  if (!supabase) throw new Error("Usage service is unavailable. Please try again later.");
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) throw new Error("Please sign in before downloading a converted file.");
  const requestId = typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `ledgerlift-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const response = await fetch("/api/consume-allowance", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ requestId }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Your conversion allowance could not be confirmed.");
}
