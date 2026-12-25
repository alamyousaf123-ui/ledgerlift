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

  const allLines: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    const rows = new Map<number, { x: number; text: string }[]>();

    for (const item of content.items as any[]) {
      if (!item.str?.trim() || !item.transform) continue;

      const y = Math.round(item.transform[5]);
      const x = item.transform[4];

      if (!rows.has(y)) rows.set(y, []);

      rows.get(y)!.push({
        x,
        text: item.str.trim()
      });
    }

    const sortedY = [...rows.keys()].sort((a, b) => b - a);

    for (const y of sortedY) {
      const line = rows
        .get(y)!
        .sort((a, b) => a.x - b.x)
        .map(item => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();

      if (line) allLines.push(line);
    }
  }

  const text = allLines.join("\n");

  // Invoice number: only match an explicit invoice number label.
  const invoiceNumber =
    text.match(
      /\binvoice\s*(?:number|no\.?|#)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\-\/]*)/i
    )?.[1] || "Not found";

  // Supports numeric and written dates.
  const datePattern =
    /\b(?:\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i;

  const invoiceDate =
    text.match(
      new RegExp(
        String.raw`\b(?:invoice\s*)?date\s*[:\-]?\s*(${datePattern.source})`,
        "i"
      )
    )?.[1] || "Not found";

  // Prefer total due / amount due / grand total.
  // Avoid matching Subtotal.
  const totalLabels = [
    /\bgrand\s+total\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\btotal\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\bamount\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i,
    /\bbalance\s+due\b\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})/i
  ];

  let total = "Not found";

  for (const pattern of totalLabels) {
    const match = text.match(pattern);
    if (match) {
      total = match[1].replace(/,/g, "");
      break;
    }
  }

  // Fall back to a standalone Total label, never Subtotal.
  if (total === "Not found") {
    for (const line of allLines) {
      const match = line.match(
        /^\s*total\s*[:\-]?\s*[£$€]?\s*([\d,]+\.\d{2})\s*$/i
      );

      if (match) {
        total = match[1].replace(/,/g, "");
      }
    }
  }

  const currency = text.includes("£")
    ? "£"
    : text.includes("€")
    ? "€"
    : text.includes("$")
    ? "$"
    : "Not found";

  // Look for a supplier name in the opening lines.
  const supplierLine = allLines
    .slice(0, 12)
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
