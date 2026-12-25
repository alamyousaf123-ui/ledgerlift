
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
