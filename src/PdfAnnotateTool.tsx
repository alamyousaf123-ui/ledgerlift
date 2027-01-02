import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function save(bytes: Uint8Array) {
  const safe = new Uint8Array(bytes.byteLength); safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a"); link.href = url; link.download = "LedgerLift-annotated.pdf";
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfAnnotateTool() {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("Reviewed");
  const [page, setPage] = useState("1");
  const [x, setX] = useState("40");
  const [y, setY] = useState("40");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function annotate() {
    if (!file || busy) return;
    setBusy(true); setMessage("");
    try {
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const pageNumber = Number(page), px = Number(x), py = Number(y);
      if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > doc.getPageCount()) throw new Error("Enter a page number within this PDF.");
      if (!Number.isFinite(px) || !Number.isFinite(py) || px < 0 || py < 0) throw new Error("Enter valid positions in PDF points.");
      const target = doc.getPage(pageNumber - 1), size = target.getSize();
      if (px > size.width || py > size.height) throw new Error(`Position must be within this page (up to ${Math.round(size.width)} × ${Math.round(size.height)} points).`);
      const font = await doc.embedFont(StandardFonts.Helvetica);
      target.drawText(text.trim() || "Note", { x: px, y: py, size: 14, font, color: rgb(0.08, 0.25, 0.45), maxWidth: Math.max(40, size.width - px) });
      await authorizeToolUsage();
      await authorizeToolUsage();
      save(await doc.save());
      setMessage("Your annotation has been added and the PDF downloaded. The original file is unchanged.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't annotate this PDF.");
    } finally { setBusy(false); }
  }

  return <section className="panel annotate-panel" id="pdf-annotate-tool">
    <h2>Add text to a PDF</h2>
    <p>Add a text note to a selected page. Position is measured in PDF points from the bottom-left corner. This adds new text; it does not edit existing PDF text.</p>
    <label className="field-label" htmlFor="annotate-pdf-file">Choose a PDF</label>
    <input id="annotate-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <label className="field-label" htmlFor="annotate-text">Text to add</label>
    <input id="annotate-text" type="text" maxLength={180} value={text} onChange={(event) => setText(event.target.value)} />
    <div className="crop-grid">
      <label className="field-label" htmlFor="annotate-page">Page number<input id="annotate-page" type="number" min="1" value={page} onChange={(event) => setPage(event.target.value)} /></label>
      <label className="field-label" htmlFor="annotate-x">Horizontal position<input id="annotate-x" type="number" min="0" value={x} onChange={(event) => setX(event.target.value)} /></label>
      <label className="field-label" htmlFor="annotate-y">Vertical position<input id="annotate-y" type="number" min="0" value={y} onChange={(event) => setY(event.target.value)} /></label>
    </div>
    <button type="button" disabled={!file || busy || !text.trim()} onClick={annotate}>{busy ? "Adding text..." : "Add text and download PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
