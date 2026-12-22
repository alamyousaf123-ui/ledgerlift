
Continued from your past chat
Committed
Excellent! Your first source file is now committed.

Step 2 — Create the main LedgerLift screen
Return to the main page of your LedgerLift repository.

Tap Add file.

Select Create new file.

Enter this exact filename:

src/App.tsx

5. Tell me when you see Enter file content.

We'll build the invoice conversion screen next, then add the extraction and Excel export functionality.

Entered
Great. Now paste the following into Enter file content for src/App.tsx.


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

Next: Save and commit this file using GitHub's green Commit changes button.

Then tell me Committed. We'll create src/extract.ts, which contains the invoice-reading logic this screen needs.

Done
Brilliant! Next we're creating the file that actually reads the PDF invoice.

Step 3 — Create src/extract.ts
Go back to your LedgerLift repository.

Tap Add file → Create new file.

Enter this exact filename:

src/extract.ts

4. When you see Enter file content, paste this:


import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export async function extractInvoice(file: File) {
  const buffer = await file.arrayBuffer();

  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer)
  }).promise;

  let text = "";

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    text += content.items
      .map((item: any) => item.str || "")
      .join(" ") + "\n";
  }

  const invoiceNumber =
    text.match(/invoice\s*(?:number|no\.?|#)?\s*[:\-]?\s*([A-Z0-9\-]+)/i)?.[1] || "Not found";

  const invoiceDate =
    text.match(/(?:invoice\s*)?date\s*[:\-]?\s*([0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4})/i)?.[1] || "Not found";

  const total =
    text.match(/(?:grand\s*)?total\s*(?:due)?\s*[:\-]?\s*[£$€]?\s*([0-9,]+\.\d{2})/i)?.[1] || "Not found";

  const currency = text.includes("£") ? "£" : text.includes("€") ? "€" : "$";

  return {
    invoiceNumber,
    invoiceDate,
    supplier: text.split(/\s+/).slice(0, 5).join(" "),
    total,
    currency
  };
}
