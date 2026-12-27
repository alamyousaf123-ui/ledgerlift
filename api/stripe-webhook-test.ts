// Sandbox webhook disabled in the deployed app.
// Sandbox events must never grant credits in the production LedgerLift database.
export default async function handler(req: any, res: any) {
  res.setHeader("Allow", "GET, HEAD");
  return res.status(410).json({
    error: "Sandbox webhook is disabled. Use a separate test environment and database."
  });
}
