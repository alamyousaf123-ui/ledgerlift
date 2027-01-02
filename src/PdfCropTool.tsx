import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";

function downloadPdf(bytes: Uint8Array, filename: string) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfCropTool() {
  const [file, setFile] = useState<File | null>(null);
  const [top, setTop] = useState("5");
  const [right, setRight] = useState("5");
  const [bottom, setBottom] = useState("5");
  const [left, setLeft] = useState("5");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function cropPdf() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const margins = [top, right, bottom, left].map((value) => Number(value));
      if (margins.some((value) => !Number.isFinite(value) || value < 0 || value > 45) ||
          Number(left) + Number(right) >= 95 || Number(top) + Number(bottom) >= 95) {
        throw new Error("Enter margins from 0 to 45%. Opposite margins must total less than 95%.");
      }
      const doc = await PDFDocument.load(await file.arrayBuffer());
      if (doc.getPageCount() === 0) throw new Error("This PDF has no pages.");
      doc.getPages().forEach((page) => {
        const { width, height } = page.getSize();
        const x = width * Number(left) / 100;
        const y = height * Number(bottom) / 100;
        const cropWidth = width * (1 - (Number(left) + Number(right)) / 100);
        const cropHeight = height * (1 - (Number(top) + Number(bottom)) / 100);
        page.setCropBox(x, y, cropWidth, cropHeight);
      });
      await authorizeToolUsage();
      downloadPdf(await doc.save(), "LedgerLift-cropped.pdf");
      setMessage("Your cropped PDF has been downloaded. The original file was not changed.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't crop this PDF. Check that it is valid and not password-protected.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel crop-panel" id="crop-pdf-tool">
    <h2>Crop PDF pages</h2>
    <p>Trim unwanted outer margins from every page. Enter the percentage to remove from each edge; the same proportional crop is applied to every page. Cropping changes the visible page area, not the original file.</p>
    <label className="field-label" htmlFor="crop-pdf-file">Choose a PDF</label>
    <input id="crop-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <div className="crop-grid">
      <label className="field-label" htmlFor="crop-top">Top (%)<input id="crop-top" type="number" min="0" max="45" value={top} onChange={(event) => setTop(event.target.value)} /></label>
      <label className="field-label" htmlFor="crop-right">Right (%)<input id="crop-right" type="number" min="0" max="45" value={right} onChange={(event) => setRight(event.target.value)} /></label>
      <label className="field-label" htmlFor="crop-bottom">Bottom (%)<input id="crop-bottom" type="number" min="0" max="45" value={bottom} onChange={(event) => setBottom(event.target.value)} /></label>
      <label className="field-label" htmlFor="crop-left">Left (%)<input id="crop-left" type="number" min="0" max="45" value={left} onChange={(event) => setLeft(event.target.value)} /></label>
    </div>
    <button type="button" disabled={!file || busy} onClick={cropPdf}>{busy ? "Cropping PDF..." : "Crop and download PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
