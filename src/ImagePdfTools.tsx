import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";
import JSZip from "jszip";
import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function embedImage(doc: PDFDocument, file: File) {
  const bytes = await file.arrayBuffer();
  if (file.type === "image/png") return doc.embedPng(bytes);
  if (file.type === "image/jpeg" || file.type === "image/jpg") return doc.embedJpg(bytes);

  // Convert browser-decodable image formats (for example WebP, GIF and BMP)
  // to JPEG before embedding, because pdf-lib only embeds PNG and JPEG.
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Image conversion is unavailable");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Image conversion failed")), "image/jpeg", 0.92)
    );
    return doc.embedJpg(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
}
export default function ImagePdfTools() {
  const [images, setImages] = useState<File[]>([]);
  const [pdf, setPdf] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [imageFormat, setImageFormat] = useState<"image/jpeg" | "image/png">("image/jpeg");
  async function imagesToPdf() {
    if (!images.length || busy) return;
    setBusy(true); setMessage("");
    try {
      const doc = await PDFDocument.create();
      for (const file of images) {
        const image = await embedImage(doc, file);
        const page = doc.addPage([image.width, image.height]);
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
      }
      const output = await doc.save();
      const safeBytes = new Uint8Array(output.byteLength);
      safeBytes.set(output);
      await authorizeToolUsage();
      downloadBlob(new Blob([safeBytes.buffer], { type: "application/pdf" }), "LedgerLift-images.pdf");
      setMessage("Your images have been combined into a PDF.");
    } catch { setMessage("One or more images could not be opened. Try JPG or PNG, or another format supported by your browser."); }
    finally { setBusy(false); }
  }
  async function pdfToImages() {
    if (!pdf || busy) return;
    setBusy(true); setMessage("");
    try {
      const task = pdfjsLib.getDocument({ data: await pdf.arrayBuffer() });
      const doc = await task.promise, zip = new JSZip();
      for (let i = 1; i <= doc.numPages; i += 1) {
        const page = await doc.getPage(i), viewport = page.getViewport({ scale: 1.7 });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Canvas unavailable");
        await page.render({ canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error("Image export failed")), imageFormat, imageFormat === "image/jpeg" ? 0.9 : undefined));
        zip.file(`page-${String(i).padStart(3, "0")}.${imageFormat === "image/jpeg" ? "jpg" : "png"}`, blob);
        canvas.width = 0; canvas.height = 0;
      }
      await authorizeToolUsage();
      downloadBlob(await zip.generateAsync({ type: "blob" }), `LedgerLift-pages-as-${imageFormat === "image/jpeg" ? "JPG" : "PNG"}.zip`);
      setMessage(`Converted ${doc.numPages} pages to ${imageFormat === "image/jpeg" ? "JPG" : "PNG"} images in a ZIP file.`);
    } catch { setMessage("We couldn't convert this PDF. Check that it is a valid, unencrypted file."); }
    finally { setBusy(false); }
  }
  return <section className="panel image-conversion-panel" id="image-conversion-tools">
    <h2>PDF and image conversion</h2>
    <p>Combine JPG, PNG and other image formats your browser can decode into a PDF, or export each PDF page as a high-quality JPG or PNG. Other image formats are converted to JPEG for PDF embedding, so transparent areas become white. Processing happens in your browser.</p>
    <label className="field-label" htmlFor="images-to-pdf">JPG or PNG images to PDF</label>
    <input id="images-to-pdf" type="file" accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif" multiple onChange={e => { setImages(Array.from(e.target.files ?? [])); setMessage(""); }} />
    {images.length > 0 && <p>{images.length} image(s) selected.</p>}
    <button type="button" disabled={!images.length || busy} onClick={imagesToPdf}>{busy ? "Working..." : "Convert images to PDF"}</button>
    <label className="field-label" htmlFor="pdf-image-format">Image output format</label>
    <select id="pdf-image-format" value={imageFormat} onChange={event => setImageFormat(event.target.value as "image/jpeg" | "image/png")}>
      <option value="image/jpeg">JPG</option><option value="image/png">PNG</option>
    </select>
    <label className="field-label" htmlFor="pdf-to-images">PDF to image files</label>
    <input id="pdf-to-images" type="file" accept="application/pdf,.pdf" onChange={e => { setPdf(e.target.files?.[0] ?? null); setMessage(""); }} />
    <button type="button" disabled={!pdf || busy} onClick={pdfToImages}>{busy ? "Working..." : "Convert PDF pages to images"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
