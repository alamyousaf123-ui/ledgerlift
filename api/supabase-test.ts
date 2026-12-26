import { createClient } from "@supabase/supabase-js";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    return res.status(405).json({
      status: "error",
      message: "Method not allowed"
    });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      status: "error",
      message: "Missing Supabase environment variable",
      urlPresent: Boolean(supabaseUrl),
      keyPresent: Boolean(supabaseKey)
    });
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { error } = await supabase
      .from("conversion_credits")
      .select("id", { count: "exact", head: true });

    if (error) {
      return res.status(500).json({
        status: "error",
        message: error.message,
        code: error.code,
        details: error.details,
        hint: error.hint
      });
    }

    return res.status(200).json({
      status: "ok",
      app: "LedgerLift",
      database: "connected",
      table: "conversion_credits"
    });
  } catch (error: any) {
    return res.status(500).json({
      status: "error",
      message: error?.message || "Unexpected connection error"
    });
  }
}
