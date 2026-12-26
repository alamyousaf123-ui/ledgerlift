export default async function handler(req: any, res: any) {
  const rawUrl = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;

  if (!rawUrl || !key) {
    return res.status(500).json({
      status: "error",
      urlPresent: Boolean(rawUrl),
      keyPresent: Boolean(key)
    });
  }

  try {
    const url = new URL(rawUrl);
    url.pathname = url.pathname.replace(/\/rest\/v1\/?$/, "");

    const response = await fetch(
      `${url.origin}/rest/v1/conversion_credits?select=id&limit=1`,
      {
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`
        }
      }
    );

    const body = await response.text();

    return res.status(200).json({
      status: response.ok ? "ok" : "error",
      httpStatus: response.status,
      response: body.slice(0, 500)
    });
  } catch (error: any) {
    return res.status(500).json({
      status: "error",
      errorName: error?.name || "Unknown",
      errorMessage: error?.message || "No error message available"
    });
  }
}
