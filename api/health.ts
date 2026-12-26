export default function handler(req: any, res: any) {
  res.status(200).json({
    status: "ok",
    app: "LedgerLift",
    message: "LedgerLift API is running"
  });
}
