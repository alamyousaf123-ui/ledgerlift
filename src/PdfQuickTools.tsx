import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

type Action = "rotate" | "extract" | "delete" | "watermark" | "number";

function parsePages(value: string, count: number): number[] {
  const selected = new Set<number>();
  for (const part of value.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
    if (!match) throw new Error("Enter pages like 1, 3-5.");
    const start = Number(match[1]), end = Number(match[2] ?? match[1]);
    if (start < 1 || end < start || end > count) throw new Error(`Page numbers must be between 1 and ${count}.`);
    for (let page = start; page <= end; page += 1) selected.add(page - 1);
  }
  if (!selected.size) throw new Error("Enter at least one page number.");
  return [...selected].sort((a, b) => a - b);
}

function savePdf(bytes: Uint8Array, filename: string) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfQuickTools() {
  const [file, setFile] = useState<File | null>(null);
  const [action, setAction] = useState<Action>("rotate");
  const [pages, setPages] = useState("");
  const [watermark, setWatermark] = useState("CONFIDENTIAL");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function run() {
    if (!file || busy) return;
    setBusy(true); setMessage("");
    try {
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      const count = pdf.getPageCount();
      const selected = pages.trim() ? parsePages(pages, count) : pdf.getPageIndices();
      if (action === "rotate") {
        selected.forEach((index) => {
          const page = pdf.getPage(index);
          page.setRotation(degrees((page.getRotation().angle + 90) % 360));
        });
      } else if (action === "delete" || action === "extract") {
        if (action === "delete" && selected.length === count) throw new Error("You cannot delete every page.");
        const output = await PDFDocument.create();
        const indices = action === "extract" ? selected : pdf.getPageIndices().filter((i) => !selected.includes(i));
        const copied = await output.copyPages(pdf, indices);
        copied.forEach((page) => output.addPage(page));
        await authorizeToolUsage();
        savePdf(await output.save(), action === "extract" ? "LedgerLift-extracted-pages.pdf" : "LedgerLift-pages-removed.pdf");
        setMessage(action === "extract" ? "Selected pages exported." : "Selected pages removed.");
        return;
      } else if (action === "watermark") {
        const font = await pdf.embedFont(StandardFonts.HelveticaBold);
        selected.forEach((index) => {
          const page = pdf.getPage(index), size = page.getSize();
          page.drawText(watermark || "CONFIDENTIAL", { x: size.width * 0.12, y: size.height * 0.48, size: Math.max(18, Math.min(size.width, size.height) * 0.07), font, color: rgb(0.65, 0.1, 0.1), opacity: 0.22, rotate: degrees(35) });
        });
      } else {
        const font = await pdf.embedFont(StandardFonts.Helvetica);
        selected.forEach((index) => {
          const page = pdf.getPage(index), size = page.getSize();
          page.drawText(`Page ${index + 1} of ${count}`, { x: size.width - 95, y: 20, size: 9, font, color: rgb(0.25, 0.25, 0.25) });
        });
      }
      await authorizeToolUsage();
      savePdf(await pdf.save(), `LedgerLift-${action}.pdf`);
      setMessage("Done — your updated PDF has been downloaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't process this PDF. Check that it is valid and not password protected.");
    } finally { setBusy(false); }
  }

  return <section className="panel quick-tools-panel" id="pdf-page-tools">
    <h2>More PDF tools</h2>
    <p>Rotate pages, extract or remove selected pages, add a watermark, or number pages. Files are processed in your browser.</p>
    <label className="field-label" htmlFor="quick-pdf-file">Choose a PDF</label>
    <input id="quick-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <label className="field-label" htmlFor="quick-action">Choose a tool</label>
    <select id="quick-action" value={action} onChange={(event) => { setAction(event.target.value as Action); setMessage(""); }}>
      <option value="rotate">Rotate selected pages 90° clockwise</option>
      <option value="extract">Extract selected pages</option>
      <option value="delete">Delete selected pages</option>
      <option value="watermark">Add watermark</option>
      <option value="number">Add page numbers</option>
    </select>
    <label className="field-label" htmlFor="quick-pages">Page numbers (optional)</label>
    <input id="quick-pages" value={pages} onChange={(event) => setPages(event.target.value)} placeholder="All pages, or e.g. 1, 3-5" />
    {action === "watermark" && <><label className="field-label" htmlFor="quick-watermark">Watermark text</label><input id="quick-watermark" value={watermark} onChange={(event) => setWatermark(event.target.value)} maxLength={60} /></>}
    <button type="button" onClick={run} disabled={!file || busy}>{busy ? "Processing PDF..." : "Process and download PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
