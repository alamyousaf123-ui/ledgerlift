import { useState } from "react";
import * as XLSX from "xlsx";
import { extractInvoice } from "./extract";

type InvoiceData = {
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  total: string;
  currency: string;
};

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [data, setData] = useState<InvoiceData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function convert() {
    if (!file) return;

    setLoading(true);
    setError("");
    setData(null);

    try {
      const result = await extractInvoice(file);
      setData(result);
    } catch {
      setError("We couldn't read this PDF. Please try another invoice.");
    } finally {
      setLoading(false);
    }
  }

  function downloadExcel() {
    if (!data) return;

    const worksheet = XLSX.utils.json_to_sheet([data]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Invoice");
    XLSX.writeFile(workbook, "LedgerLift-invoice.xlsx");
  }

  return (
    <main className="app">
      <header className="header">
        <h1>LedgerLift</h1>
        <p>Turn your invoices into Excel spreadsheets.</p>
      </header>

      <section className="panel">
        <h2>PDF to Excel</h2>
        <p>Choose a PDF invoice to extract its details.</p>

        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => {
            setFile(event.target.files?.[0] || null);
            setData(null);
            setError("");
          }}
        />

        {file && <p>Selected: {file.name}</p>}

        <button onClick={convert} disabled={!file || loading}>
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
            <button onClick={downloadExcel}>
              Download Excel file
            </button>
          </div>
        )}
      </section>

      <footer>LedgerLift · Simple document conversion</footer>
    </main>
  );
}
