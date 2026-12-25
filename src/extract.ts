import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

type TextItem = {
  x: number;
  y: number;
  text: string;
};

type TextRow = {
  y: number;
  items: { x: number; text: string }[];
};

export async function extractInvoice(file: File) {
  const buffer = await file.arrayBuffer();

  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer)
  }).promise;

  const allLines: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    const items: TextItem[] = [];

    for (const item of content.items as any[]) {
      if (!item.str?.trim() || !item.transform) continue;

      items.push({
        x: item.transform[4],
        y: item.transform[5],
        text: item.str.trim()
      });
    }

    items.sort((a, b) => b.y - a.y || a.x - b.x);

    const rows: TextRow[] = [];

    for (const item of items) {
      const existingRow = rows.find(
        row => Math.abs(row.y - item.y) <= 2.5
      );

      if (existingRow) {
        existingRow.items.push({
          x: item.x,
          text: item.text
        });
      } else {
        rows.push({
          y: item.y,
          items: [{
            x: item.x,
            text: item.text
          }]
        });
      }
    }

    rows.sort((a, b) => b.y - a.y);

    for (const row of rows) {
      const line = row.items
        .sort((a, b) => a.x - b.x)
        .map(item => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (line) allLines.push(line);
    }
  }

  const text = allLines.join("\n");

  // Extract invoice number from the same visual line.
  let invoiceNumber = "Not found";

  for (const line of allLines) {
    const match = line.match(
      /\binvoice\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9./-]*)/i
    );

    if (match) {
      invoiceNumber = match[1];
      break;
    }
  }

  // Extract invoice date.
  const datePattern =
    /\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i;

  let invoiceDate = "Not found";

  for (const line of allLines) {
    const match = line.match(
      new RegExp(
        String.raw`\binvoice\s*date\s*[:\-]?\s*(${datePattern.source})`,
        "i"
      )
    );

    if (match) {
      invoiceDate = match[1];
      break;
    }
  }

  // Extract total due.
  const totalPatterns = [
    /\bgrand\s+total\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\btotal\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\bamount\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\bbalance\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i
  ];

  let total = "Not found";

  for (const line of allLines) {
    for (const pattern of totalPatterns) {
      const match = line.match(pattern);

      if (match) {
        total = match[1].replace(/,/g, "");
        break;
      }
    }

    if (total !== "Not found") break;
  }

  if (total === "Not found") {
    for (const line of allLines) {
      const match = line.match(
        /^\s*total\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})\s*$/i
      );

      if (match) {
        total = match[1].replace(/,/g, "");
        break;
      }
    }
  }

  // Detect currency.
  const currency = text.includes("£")
    ? "£"
    : text.includes("€")
    ? "€"
    : text.includes("$")
    ? "$"
    : "Not found";

  // Detect supplier.
  const supplierLine = allLines
    .slice(0, 20)
    .find(line =>
      /\b(Ltd|Limited|LLP|PLC|Inc\.?|Corporation)\b/i.test(line)
    );

  const supplier = supplierLine || "Not found";

  return {
    invoiceNumber,
    invoiceDate,
    supplier,
    total,
    currency
  };
}
