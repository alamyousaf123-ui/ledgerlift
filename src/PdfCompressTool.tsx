import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument } from "pdf-lib";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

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

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error("Your browser couldn't encode this page image."));
        return;
      }
      resolve(new Uint8Array(await blob.arrayBuffer()));
    }, "image/jpeg", quality);
  });
}

export default function PdfCompressTool() {
  const [file, setFile] = useState<File | null>(null);
  const [quality, setQuality] = useState("balanced");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");

  async function compress() {
    if (!file || busy) return;
    setBusy(true);
    setProgress("Opening PDF…");
    setMessage("");
    try {
      const source = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      if (source.numPages > 30) throw new Error("For browser performance, visual compression is limited to 30 pages per run. Split the PDF and process smaller files.");
      const settings = quality === "small"
        ? { scale: 1.15, jpeg: 0.48 }
        : quality === "high"
          ? { scale: 2, jpeg: 0.82 }
          : { scale: 1.5, jpeg: 0.65 };
      const output = await PDFDocument.create();
      for (let pageNumber = 1; pageNumber <= source.numPages; pageNumber += 1) {
        setProgress(`Compressing page ${pageNumber} of ${source.numPages}…`);
        const page = await source.getPage(pageNumber);
        const baseViewport = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: settings.scale });
        if (viewport.width * viewport.height > 18000000) throw new Error(`Page ${pageNumber} is too large to process safely at this quality. Choose Smaller file or split the document.`);
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("Your browser couldn't prepare a page for compression.");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: context, viewport }).promise;
        const jpg = await canvasToJpeg(canvas, settings.jpeg);
        const image = await output.embedJpg(jpg);
        const outputPage = output.addPage([baseViewport.width, baseViewport.height]);
        outputPage.drawImage(image, { x: 0, y: 0, width: baseViewport.width, height: baseViewport.height });
        canvas.width = 0;
        canvas.height = 0;
        page.cleanup();
      }
      const bytes = await output.save({ useObjectStreams: true });
      await authorizeToolUsage();
      downloadPdf(bytes, file.name.replace(/\.pdf$/i, "") + "-compressed.pdf");
      const before = file.size;
      const after = bytes.byteLength;
      const percent = before ? Math.round((1 - after / before) * 100) : 0;
      const delta = after < before ? `${percent}% smaller` : `${Math.round((after / before - 1) * 100)}% larger`;
      setMessage(`Compressed PDF downloaded. Size: ${before.toLocaleString()} → ${after.toLocaleString()} bytes (${delta}).${after >= before ? " This file was already efficient; the visual copy is larger." : ""}`);
      setProgress("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't compress this PDF.");
      setProgress("");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" id="pdf-compress-tool">
    <h2>Compress PDF — reduce file size</h2>
    <p>Creates a smaller, image-based visual copy by rendering each page and recompressing it. Choose a balance between file size and clarity. The original file is not changed.</p>
    <p className="purchase-note"><strong>Important:</strong> This method rasterises pages. Text will no longer be selectable or searchable, and forms, links, bookmarks, accessibility structure and digital signatures are not retained. Do not use it where those features must be preserved. Check the downloaded file before sharing.</p>
    <label className="field-label" htmlFor="compress-pdf-file">Choose a PDF</label>
    <input id="compress-pdf-file" type="file" accept="application/pdf,.pdf" onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); setProgress(""); }} />
    <label className="field-label" htmlFor="compress-pdf-quality">Compression quality</label>
    <select id="compress-pdf-quality" value={quality} onChange={event => setQuality(event.target.value)} disabled={busy}>
      <option value="small">Smaller file — lower image quality</option>
      <option value="balanced">Balanced — recommended</option>
      <option value="high">Higher quality — larger file</option>
    </select>
    <button type="button" disabled={!file || busy} onClick={compress}>{busy ? "Compressing…" : "Compress and download"}</button>
    {progress && <p role="status">{progress}</p>}
    {message && <p className={message.startsWith("Compressed PDF downloaded") ? "success" : "error"} role="status">{message}</p>}
  </section>;
}
