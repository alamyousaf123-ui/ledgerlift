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

  // Extract text while keeping items on the same visual line together.
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    const items: { x: number; y: number; text: string }[] = [];

    for (const item of content.items as any[]) {
      if (!item.str?.trim() || !item.transform) continue;

      items.push({
        x: item.transform[4],
        y: item.transform[5],
        text: item.str.trim()
      });
    }

    items.sort((a, b) => b.y - a.y || a.x - b.x);

    const rows: {
      y: number;
      items: { x: number; text: string }[];
    }[] = [];

    for (const item of items) {
      let row = rows.find(
        r => Math.abs(r.y - item.y) <= 2.5
      );

      if (!row) {
        row = { y: item.y, items: [] };
        rows.push(row);
      }

      row.items.push({
        x: item.x,
        text: item.text
      });
    }
