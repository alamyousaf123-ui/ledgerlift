import * as pdfjsLib from "pdfjs-dist";
import { createWorker } from "tesseract.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url
).toString();

export type InvoiceData = {
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  total: string;
  currency: string;
  netAmount: string;
  vatAmount: string;
  vatRate: string;
};

type TextItem = { x: number; y: number; text: string };
type TextRow = { y: number; items: { x: number; text: string }[] };

function buildRows(items: TextItem[]): string[] {
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextRow[] = [];

  for (const item of items) {
    let row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= 2.5);
    if (!row) {
      row = { y: item.y, items: [] };
      rows.push(row);
    }
    row.items.push({ x: item.x, text: item.text });
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) =>
      row.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter(Boolean);
}

function cleanText(value: string): string {
  return value
    .replace(/[\u00a0\u2007\u202f]/g, " ")
    .replace(/[|]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\r/g, "\n")
    .trim();
}

function valueAfterLabel(lines: string[], label: RegExp): string {
  for (let i = 0; i < lines.length; i++) {
    const match = lines[i].match(label);
    if (!match) continue;

    const remainder = lines[i]
      .slice(match.index! + match[0].length)
      .replace(/^\s*[:#\-–—]?\s*/, "")
      .trim();

    if (remainder) return remainder;

    const next = lines[i + 1]?.trim();
    if (next && !/^(invoice|billing details|payment due|due date)$/i.test(next)) {
      return next;
    }
  }
  return "";
}

function findInvoiceNumber(lines: string[]): string {
  // Invoice IDs must contain a digit and a separator, or use a known prefix.
  // This prevents ordinary words such as "Retail" being mistaken for IDs.
  const idPattern =
    /\b([A-Z]{1,8}[-/][A-Z0-9][A-Z0-9./_-]*\d[A-Z0-9./_-]*|(?:INV|IN|BILL|BW|OS|ND|RE|HVT)[-/]?[A-Z0-9][A-Z0-9./_-]{2,})\b/i;

  const explicitInvoiceLabel =
    /\binvoice\s*(?:number|no\.?|#|reference|ref\.?)\s*[:#\-–—]?\s*/i;

  // First look for an explicit invoice number label.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const labelMatch = explicitInvoiceLabel.exec(line);

    if (!labelMatch) continue;

    const after = line
      .slice(labelMatch.index + labelMatch[0].length)
      .trim();

    const sameLine = after.match(idPattern);
    if (sameLine) return sameLine[1];

    // Some PDFs and OCR results put the number on the next line.
    for (const nearby of lines.slice(i + 1, i + 3)) {
      const next = nearby.match(idPattern);
      if (next) return next[1];
    }
  }

  // Next accept standalone Reference or Ref labels.
  // Anchor the label to the beginning to avoid customer-name false matches.
  const referenceLabel = /^\s*(?:reference|ref\.?)\s*[:#\-–—]?\s*/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    const labelMatch = referenceLabel.exec(line);

    if (!labelMatch) continue;

    const after = line
      .slice(labelMatch[0].length)
      .trim();

    const sameLine = after.match(idPattern);
    if (sameLine) return sameLine[1];

    for (const nearby of lines.slice(i + 1, i + 3)) {
      const next = nearby.match(idPattern);
      if (next) return next[1];
    }
  }

  // Final fallback for common supplier invoice-number prefixes.
  for (const line of lines.slice(0, 35)) {
    const match = line.match(
      /\b(?:INV|IN|BILL|BW|OS|ND|RE|HVT)[-/]?[A-Z0-9][A-Z0-9./_-]{3,}\b/i
    );

    if (match && !/^(INVOICE|BILLING)$/i.test(match[0])) {
      return match[0];
    }
  }

  return "Not found";
}

function findDate(lines: string[]): string {
  const datePattern =
    /\b(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*,?\s*\d{4})\b/i;

  // Search explicit invoice-issue labels first. Never let "Due date" or
  // "Payment due" satisfy the generic word "date".
  const explicitLabels =
    /\b(?:invoice\s*date|date\s*of\s*issue|invoice\s*issued|issued\s*on|issued)\b/i;
  const genericDateLabel = /^\s*date\s*[:#\-–—]/i;

  for (const line of lines) {
    if (!explicitLabels.test(line)) continue;
    const label = explicitLabels.exec(line);
    const value = label
      ? line.slice(label.index + label[0].length)
      : line;
    const found = value.match(datePattern);
    if (found) return found[0];
  }

  // Some invoices put the label and value on separate lines.
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!explicitLabels.test(line)) continue;
    const next = lines[i + 1]?.trim();
    if (next && !/^(?:due\s*date|payment\s*due)\b/i.test(next)) {
      const found = next.match(datePattern);
      if (found) return found[0];
    }
  }

  // Accept a plain "Date:" label only after explicit invoice-date labels.
  for (const line of lines) {
    if (!genericDateLabel.test(line) || /due\s*date|payment\s*due/i.test(line)) {
      continue;
    }
    const value = line.replace(genericDateLabel, "");
    const found = value.match(datePattern);
    if (found) return found[0];
  }

  return "Not found";
}

function findTotal(lines: string[]): string {
  const priorities = [
    /\bamount\s*(?:payable|due)\b/i,
    /\bgrand\s*total\b/i,
    /\btotal\s*due\b/i,
    /\bbalance\s*due\b/i,
    /\btotal\b/i,
  ];

  const money =
    /(?:£|€|\$|GBP|EUR|USD)?\s*([0-9]{1,3}(?:[, ][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2}))/i;

  for (const label of priorities) {
    for (const line of lines) {
      if (!label.test(line) || /sub\s*total|tax total|vat total/i.test(line)) {
        continue;
      }

      const match = line.match(money);
      if (match) {
        return match[1]
          .replace(/[ ,]/g, "")
          .replace(/,(?=\d{2}$)/, ".");
      }
    }
  }

  return "Not found";
}

function findLabeledAmount(lines: string[], labels: RegExp[]): string {
  const money = /(?:£|€|\$|GBP|EUR|USD)?\s*([0-9]{1,3}(?:[, ][0-9]{3})*(?:[.,][0-9]{2})|[0-9]+(?:[.,][0-9]{2}))/i;
  for (const label of labels) {
    for (const line of lines) {
      if (!label.test(line)) continue;
      const remainder = line.replace(label, "");
      const match = remainder.match(money);
      if (match) return match[1].replace(/[ ,]/g, "").replace(/,(?=\d{2}$)/, ".");
    }
  }
  return "Not found";
}

function findVatRate(lines: string[]): string {
  for (const line of lines) {
    if (/\b(?:vat|tax)\b/i.test(line)) {
      const match = line.match(/\b(\d{1,2}(?:\.\d{1,2})?)\s*%/);
      if (match) return match[1] + "%";
    }
  }
  return "Not found";
}

function findCurrency(text: string): string {
  if (/€|\bEUR\b/i.test(text)) return "€";
  if (/\$|\bUSD\b/i.test(text)) return "$";
  if (/£|\bGBP\b/i.test(text)) return "£";
  if (/\bCAD\b/i.test(text)) return "CAD";
  if (/\bAUD\b/i.test(text)) return "AUD";
  return "Not found";
}

function findSupplier(lines: string[]): string {
  const companyEnding =
    /\b(?:LTD|LIMITED|LLP|PLC|INC\.?|LLC|CORP(?:ORATION)?|GMBH|OY|BV|S\.A\.?|SRL)\b\.?$/i;

  const ignored =
    /^(invoice|tax invoice|sample invoice|billing details|bill to|from|statement|receipt)$/i;

  const opening = lines.slice(0, 24);

  for (let i = 0; i < opening.length; i++) {
    const current = opening[i]
      .replace(/^\s*(?:from\s*:?\s*)/i, "")
      .trim();

    if (ignored.test(current)) continue;
    if (companyEnding.test(current)) return current;

    const next = opening[i + 1]?.trim();

    if (
      next &&
      companyEnding.test(next) &&
      !ignored.test(current) &&
      current.length < 65
    ) {
      return `${current} ${next}`.replace(/\s+/g, " ").trim();
    }
  }

  // Fallback: use the first plausible named heading, not the customer's Bill To name.
  for (const line of opening.slice(0, 12)) {
    if (
      ignored.test(line) ||
      /\b(?:invoice|bill to|ship to|date|reference)\b/i.test(line)
    ) {
      continue;
    }

    if (/[A-Za-z]{3,}/.test(line) && line.length >= 5 && line.length <= 70) {
      return line;
    }
  }

  return "Not found";
}

async function extractPdfText(
  pdf: pdfjsLib.PDFDocumentProxy
): Promise<string[]> {
  const allLines: string[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items: TextItem[] = [];

    for (const raw of content.items as any[]) {
      if (typeof raw.str !== "string" || !raw.str.trim() || !raw.transform) {
        continue;
      }

      items.push({
        x: raw.transform[4],
        y: raw.transform[5],
        text: raw.str.trim(),
      });
    }

    allLines.push(...buildRows(items));
  }

  return allLines;
}

async function extractWithOcr(
  pdf: pdfjsLib.PDFDocumentProxy
): Promise<string[]> {
  const worker = await createWorker("eng");
  const ocrLines: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d");

      if (!context) continue;

      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      try {
        await page.render({
          canvasContext: context,
          viewport,
        }).promise;

        const result = await worker.recognize(canvas);

        ocrLines.push(
          ...cleanText(result.data.text)
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean)
        );
      } finally {
        // Release the rendered page bitmap even if rendering or OCR fails.
        canvas.width = 0;
        canvas.height = 0;
      }
    }
  } finally {
    await worker.terminate();
  }

  return ocrLines;
}

async function readPdfLines(file: File): Promise<string[]> {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });
  const pdf = await loadingTask.promise;

  try {
    let lines = await extractPdfText(pdf);
    const selectableText = cleanText(lines.join("\n"));
    // Image-only scans have little or no selectable text. Use OCR only when needed.
    if (selectableText.replace(/\s/g, "").length < 40) {
      const ocrLines = await extractWithOcr(pdf);
      if (ocrLines.length) lines = ocrLines;
    }
    return lines;
  } finally {
    // Release PDF.js workers and document resources after every file.
    await pdf.destroy();
  }
}

export async function extractInvoice(file: File): Promise<InvoiceData> {
  const lines = await readPdfLines(file);
  const fullText = cleanText(lines.join("\n"));
  return {
    invoiceNumber: findInvoiceNumber(lines),
    invoiceDate: findDate(lines),
    supplier: findSupplier(lines),
    total: findTotal(lines),
    currency: findCurrency(fullText),
    netAmount: findLabeledAmount(lines, [/\b(?:net amount|net total|subtotal|sub-total|sub total)\b/i]),
    vatAmount: findLabeledAmount(lines, [/\b(?:vat amount|total vat|vat total|tax amount|sales tax)\b/i]),
    vatRate: findVatRate(lines),
  };
}

export async function extractReceipt(file: File): Promise<InvoiceData> {
  const lines = await readPdfLines(file);
  const fullText = cleanText(lines.join("\n"));
  const receiptDateLabels = /\b(?:transaction date|purchase date|receipt date|date of purchase|date)\b/i;
  const datePattern = /\b(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2}|\d{1,2}\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*,?\s*\d{4})\b/i;
  let receiptDate = "Not found";
  for (let i = 0; i < lines.length; i++) {
    if (!receiptDateLabels.test(lines[i])) continue;
    const sameLine = lines[i].replace(receiptDateLabels, "").match(datePattern);
    const nextLine = lines[i + 1]?.match(datePattern);
    const found = sameLine ?? nextLine;
    if (found) { receiptDate = found[0]; break; }
  }
  if (receiptDate === "Not found") {
    for (const line of lines) {
      const found = line.match(datePattern);
      if (found) { receiptDate = found[0]; break; }
    }
  }
  const referenceLabels = /\b(?:receipt|transaction|till|terminal|order)\s*(?:number|no\.?|#|id|reference|ref\.?)\s*[:#-]?\s*([A-Z0-9-]{3,})/i;
  let reference = "Not found";
  for (const line of lines) {
    const found = line.match(referenceLabels);
    if (found) { reference = found[1]; break; }
  }
  const merchant = findSupplier(lines);
  return {
    invoiceNumber: reference,
    invoiceDate: receiptDate,
    supplier: merchant,
    total: findTotal(lines),
    currency: findCurrency(fullText),
    netAmount: findLabeledAmount(lines, [/\b(?:net|subtotal|sub-total|sub total)\b/i]),
    vatAmount: findLabeledAmount(lines, [/\b(?:vat|tax)\s*(?:amount|total)\b/i]),
    vatRate: findVatRate(lines),
  };
}
