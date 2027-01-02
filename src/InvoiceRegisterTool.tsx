import { useState } from "react";
import { extractInvoice, type InvoiceData } from "./extract";
import * as XLSX from "xlsx";

type Row = InvoiceData & { fileName: string; status: string };

export default function InvoiceRegisterTool({ onConsumeCredit }: { onConsumeCredit: () => Promise<void> }) {
  const [files, setFiles] = useState<File[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");

  async function processBatch() {
    if (!files.length || busy) return;
    setBusy(true);
    setRows([]);
    setMessage("");
    const results: Row[] = [];
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index];
        setProgress(`Reading invoice ${index + 1} of ${files.length}: ${file.name}`);
        try {
          const data = await extractInvoice(file);
          results.push({ fileName: file.name, ...data, status: [data.invoiceNumber, data.invoiceDate, data.supplier, data.total, data.currency].every(value => value !== "Not found") ? "Review" : "Needs review" });
        } catch {
          results.push({ fileName: file.name, invoiceNumber: "Not found", invoiceDate: "Not found", supplier: "Not found", netAmount: "Not found", vatAmount: "Not found", vatRate: "Not found", total: "Not found", currency: "Not found", status: "Could not read" });
        }
        setRows([...results]);
      }
      setMessage(`Finished processing ${results.length} invoice(s). Check each extracted value against the original before using it for bookkeeping or VAT returns.`);
    } finally {
      setBusy(false);
      setProgress("");
    }
  }

  async function downloadRegister() {
    if (!rows.length || busy) return;
    setBusy(true);
    setMessage("");
    const workbook = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rows.map(({ fileName, invoiceNumber, invoiceDate, supplier, netAmount, vatAmount, vatRate, total, currency, status }) => ({
      "Source file": fileName,
      "Invoice number": invoiceNumber,
      "Invoice date": invoiceDate,
      "Supplier": supplier,
      "Net amount (as printed)": netAmount,
      "VAT amount (as printed)": vatAmount,
      "VAT rate (as printed)": vatRate,
      "Gross/total (as printed)": total,
      "Currency": currency,
      "Review status": status
    })));
    sheet["!cols"] = [{ wch: 34 }, { wch: 20 }, { wch: 18 }, { wch: 34 }, { wch: 22 }, { wch: 22 }, { wch: 18 }, { wch: 22 }, { wch: 12 }, { wch: 18 }];
    XLSX.utils.book_append_sheet(workbook, sheet, "Invoice register");
    try {
      // Prepare the complete workbook before charging, so generation errors do not consume a credit.
      const bytes = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      await onConsumeCredit();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "LedgerLift-invoice-register.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Your invoice register is ready. One credit was used. Check every extracted value against the original invoices.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not authorise this export. No register was downloaded.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" id="invoice-register-tool">
    <h2>Bulk invoice extraction and invoice register</h2>
    <p>Select multiple PDF invoices to extract invoice number, date, supplier, net amount, VAT amount, VAT rate, total and currency into one Excel register. Files are processed locally in your browser; scanned documents may take longer.</p>
    <p className="purchase-note"><strong>Important:</strong> Extraction can be wrong or incomplete. Check every row against its original invoice. This is not a VAT calculation or accounting validation service.</p>
    <label className="field-label" htmlFor="invoice-register-files">Choose multiple PDF invoices</label>
    <input id="invoice-register-files" type="file" accept="application/pdf,.pdf" multiple onChange={event => { setFiles(Array.from(event.target.files ?? [])); setRows([]); setMessage(""); }} />
    {files.length > 0 && <p>{files.length} PDF file(s) selected.</p>}
    <button type="button" disabled={!files.length || busy} onClick={processBatch}>{busy ? "Processing invoices…" : "Extract invoice details"}</button>
    {progress && <p role="status">{progress}</p>}
    {rows.length > 0 && <>
      <div className="table-wrap">
        <table><thead><tr><th>File</th><th>Invoice no.</th><th>Date</th><th>Supplier</th><th>Net</th><th>VAT</th><th>VAT rate</th><th>Total</th><th>Currency</th><th>Review</th></tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row.fileName + index}><td>{row.fileName}</td><td>{row.invoiceNumber}</td><td>{row.invoiceDate}</td><td>{row.supplier}</td><td>{row.netAmount}</td><td>{row.vatAmount}</td><td>{row.vatRate}</td><td>{row.total}</td><td>{row.currency}</td><td>{row.status}</td></tr>)}</tbody></table>
      </div>
      <button type="button" onClick={downloadRegister} disabled={busy}>{busy ? "Preparing secure download…" : "Download Excel invoice register (1 credit)"}</button>
    </>}
    {message && <p className="success" role="status" aria-live="polite">{message}</p>}
  </section>;
}
