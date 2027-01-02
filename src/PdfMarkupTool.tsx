import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument, rgb } from "pdf-lib";

function download(bytes: Uint8Array) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "LedgerLift-marked-up.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfMarkupTool() {
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("highlight");
  const [page, setPage] = useState("1");
  const [x, setX] = useState("40");
  const [y, setY] = useState("40");
  const [width, setWidth] = useState("180");
  const [height, setHeight] = useState("28");
  const [opacity, setOpacity] = useState("0.35");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function applyMarkup() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const pageNumber = Number(page), px = Number(x), py = Number(y);
      const w = Number(width), h = Number(height), alpha = Number(opacity);
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.getPageCount()) throw new Error("Enter a page number within this PDF.");
      if (![px, py, w, h, alpha].every(Number.isFinite) || px < 0 || py < 0 || w <= 0 || h <= 0 || alpha < 0.05 || alpha > 1) throw new Error("Check the position, size and opacity values.");
      const target = doc.getPage(pageNumber - 1), size = target.getSize();
      if (px + w > size.width || py + h > size.height) throw new Error(`The markup must fit within this page (up to ${Math.round(size.width)} × ${Math.round(size.height)} points).`);
      const yellow = rgb(1, 0.88, 0.1);
      const blue = rgb(0.05, 0.38, 0.8);
      if (kind === "highlight") {
        target.drawRectangle({ x: px, y: py, width: w, height: h, color: yellow, opacity: alpha, borderWidth: 0 });
      } else if (kind === "underline") {
        target.drawLine({ start: { x: px, y: py }, end: { x: px + w, y: py }, thickness: Math.max(1, h / 8), color: blue, opacity: alpha });
      } else if (kind === "strike") {
        target.drawLine({ start: { x: px, y: py + h / 2 }, end: { x: px + w, y: py + h / 2 }, thickness: Math.max(1, h / 8), color: rgb(0.85, 0.12, 0.12), opacity: alpha });
      } else if (kind === "rectangle") {
        target.drawRectangle({ x: px, y: py, width: w, height: h, borderColor: blue, borderWidth: 2, borderOpacity: alpha });
      } else {
        target.drawEllipse({ x: px + w / 2, y: py + h / 2, xScale: w / 2, yScale: h / 2, borderColor: blue, borderWidth: 2, borderOpacity: alpha });
      }
      await authorizeToolUsage();
      download(await doc.save());
      setMessage("Markup added and the new PDF downloaded. The original file is unchanged. Markup is visual only and is not secure redaction.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't add markup to this PDF.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel markup-panel" id="pdf-markup-tool">
    <h2>Highlight and mark up a PDF</h2>
    <p>Add a visual highlight, underline, strike-through, rectangle or ellipse to a page. Positions and sizes are measured in PDF points from the bottom-left corner. This does not remove confidential content.</p>
    <label className="field-label" htmlFor="markup-file">Choose a PDF</label>
    <input id="markup-file" type="file" accept="application/pdf,.pdf" onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <label className="field-label" htmlFor="markup-kind">Markup type</label>
    <select id="markup-kind" value={kind} onChange={event => setKind(event.target.value)}>
      <option value="highlight">Highlight</option><option value="underline">Underline</option><option value="strike">Strike-through</option><option value="rectangle">Rectangle outline</option><option value="ellipse">Ellipse outline</option>
    </select>
    <div className="crop-grid">
      <label className="field-label" htmlFor="markup-page">Page<input id="markup-page" type="number" min="1" value={page} onChange={event => setPage(event.target.value)} /></label>
      <label className="field-label" htmlFor="markup-x">X position<input id="markup-x" type="number" min="0" value={x} onChange={event => setX(event.target.value)} /></label>
      <label className="field-label" htmlFor="markup-y">Y position<input id="markup-y" type="number" min="0" value={y} onChange={event => setY(event.target.value)} /></label>
      <label className="field-label" htmlFor="markup-width">Width<input id="markup-width" type="number" min="1" value={width} onChange={event => setWidth(event.target.value)} /></label>
      <label className="field-label" htmlFor="markup-height">Height<input id="markup-height" type="number" min="1" value={height} onChange={event => setHeight(event.target.value)} /></label>
      <label className="field-label" htmlFor="markup-opacity">Opacity (0.05–1)<input id="markup-opacity" type="number" min="0.05" max="1" step="0.05" value={opacity} onChange={event => setOpacity(event.target.value)} /></label>
    </div>
    <button type="button" disabled={!file || busy} onClick={applyMarkup}>{busy ? "Adding markup..." : "Apply markup and download PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
