import { useState } from "react";
import { extractReceipt } from "./extract";
import * as XLSX from "xlsx";

type Receipt = { fileName: string; merchant: string; date: string; reference: string; netAmount: string; vatAmount: string; vatRate: string; total: string; currency: string; review: string };

export default function ReceiptExtractorTool({ onConsumeCredit }: { onConsumeCredit: () => Promise<void> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");

  async function extractReceipts() {
    if (!files.length || busy) return;
    setBusy(true); setRows([]); setMessage("");
    const results: Receipt[] = [];
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        setProgress(`Reading receipt ${index + 1} of ${files.length}: ${file.name}`);
        try {
          const data = await extractReceipt(file);
          results.push({
            fileName: file.name,
            merchant: data.supplier,
            date: data.invoiceDate,
            reference: data.invoiceNumber,
            netAmount: data.netAmount,
            vatAmount: data.vatAmount,
            vatRate: data.vatRate,
            total: data.total,
            currency: data.currency,
            review: [data.supplier, data.invoiceDate, data.total].every(v => v && v !== "Not found") ? "Review" : "Needs review",
          });
        } catch {
          results.push({ fileName: file.name, merchant: "Not found", date: "Not found", reference: "Not found", netAmount: "Not found", vatAmount: "Not found", vatRate: "Not found", total: "Not found", currency: "Not found", review: "Could not read" });
        }
        setRows([...results]);
      }
      setMessage(`Processed ${results.length} receipt file(s). Verify each value against the original.`);
    } finally { setBusy(false); setProgress(""); }
  }

  async function exportReceipts() {
    if (!rows.length || busy) return;
    setBusy(true); setMessage("");
    try {
      const sheet = XLSX.utils.json_to_sheet(rows.map(row => ({
        "Source file": row.fileName, "Merchant / supplier": row.merchant,
        "Date": row.date, "Receipt / invoice reference": row.reference,
        "Net amount (as printed)": row.netAmount, "VAT amount (as printed)": row.vatAmount,
        "VAT rate (as printed)": row.vatRate, "Total (as printed)": row.total,
        "Currency": row.currency, "Review status": row.review,
      })));
      const book = XLSX.utils.book_new();
      sheet["!cols"] = [{ wch: 34 }, { wch: 30 }, { wch: 18 }, { wch: 24 }, { wch: 22 }, { wch: 22 }, { wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(book, sheet, "Receipts");
      const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" });
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      await onConsumeCredit();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "LedgerLift-receipts.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Receipt register exported. One credit was used. Check the results against the originals.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Export could not be authorised.");
    } finally { setBusy(false); }
  }

  return (
    <section className="panel" id="receipt-extractor-tool">
      <p className="eyebrow">FINANCE WORKSPACE</p>
      <h2>Receipt and expense extraction</h2>
      <p>Extract merchant or supplier, date, reference, net amount, VAT amount, VAT rate, total and currency as printed on PDF receipts. Batch-process several documents into one Excel expense register.</p>
      <p><strong>Privacy:</strong> supported documents are processed in your browser.</p>
      <label htmlFor="receipt-files">Choose receipt PDFs</label>
      <input id="receipt-files" type="file" accept="application/pdf,.pdf" multiple onChange={event => { setFiles(Array.from(event.target.files ?? [])); setRows([]); setMessage(""); }} />
      {files.length > 0 && <p>{files.length} file(s) selected.</p>}
      <button type="button" onClick={extractReceipts} disabled={!files.length || busy}>{busy ? "Extracting…" : "Extract receipt details"}</button>
      {progress && <p role="status" aria-live="polite">{progress}</p>}
      {rows.length > 0 && <>
        <div className="table-wrap"><table><thead><tr><th>Source file</th><th>Merchant</th><th>Date</th><th>Reference</th><th>Net</th><th>VAT</th><th>VAT rate</th><th>Total</th><th>Currency</th><th>Review</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index}><td>{row.fileName}</td><td>{row.merchant}</td><td>{row.date}</td><td>{row.reference}</td><td>{row.netAmount}</td><td>{row.vatAmount}</td><td>{row.vatRate}</td><td>{row.total}</td><td>{row.currency}</td><td>{row.review}</td></tr>)}</tbody></table></div>
        <button type="button" onClick={exportReceipts} disabled={busy}>{busy ? "Preparing export…" : "Download expense register (1 credit)"}</button>
      </>}
      {message && <p role="status">{message}</p>}
      <p className="fine-print">Receipt layouts vary and extraction can be incomplete. This is an extraction aid, not an accounting or tax service. Verify all amounts, dates and supplier details before relying on the spreadsheet.</p>
    </section>
  );
}
