import { createClient } from "@supabase/supabase-js";

export default async function handler(req: any, res: any) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      status: "error",
      message: "Supabase environment variables are missing"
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
        message: "Supabase connection test failed"
      });
    }

    return res.status(200).json({
      status: "ok",
      app: "LedgerLift",
      database: "connected",
      table: "conversion_credits"
    });
  } catch {
    return res.status(500).json({
      status: "error",
      message: "Unable to connect to Supabase"
    });
  }
