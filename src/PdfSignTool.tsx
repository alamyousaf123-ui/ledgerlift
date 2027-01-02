import { useRef, useState, type PointerEvent } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";

type Position = "left" | "center" | "right";

function downloadPdf(bytes: Uint8Array, filename: string) {
  const safeBytes = new Uint8Array(bytes.byteLength);
  safeBytes.set(bytes);
  const url = URL.createObjectURL(new Blob([safeBytes.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfSignTool() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [pageNumber, setPageNumber] = useState("1");
  const [position, setPosition] = useState<Position>("center");
  const [hasSignature, setHasSignature] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * (canvas.width / bounds.width),
      y: (event.clientY - bounds.top) * (canvas.height / bounds.height),
    };
  }

  function startDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const p = point(event);
    if (!canvas || !p) return;
    canvas.setPointerCapture(event.pointerId);
    const context = canvas.getContext("2d");
    if (!context) return;
    drawingRef.current = true;
    context.beginPath();
    context.moveTo(p.x, p.y);
    context.lineWidth = 4;
    context.lineCap = "round";
    context.lineJoin = "round";
    context.strokeStyle = "#18213d";
  }

  function draw(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const p = point(event);
    const context = canvasRef.current?.getContext("2d");
    if (!p || !context) return;
    context.lineTo(p.x, p.y);
    context.stroke();
    setHasSignature(true);
  }

  function stopDrawing() {
    drawingRef.current = false;
  }

  function clearSignature() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
    setMessage("");
  }

  async function signPdf() {
    if (!file || !hasSignature || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const pdf = await PDFDocument.load(await file.arrayBuffer());
      const pageIndex = Number(pageNumber) - 1;
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= pdf.getPageCount()) {
        throw new Error(`Choose a page between 1 and ${pdf.getPageCount()}.`);
      }
      const canvas = canvasRef.current;
      if (!canvas) throw new Error("Please draw your signature first.");
      const signature = await pdf.embedPng(canvas.toDataURL("image/png"));
      const page = pdf.getPage(pageIndex);
      const pageSize = page.getSize();
      const width = Math.min(180, pageSize.width * 0.34);
      const height = width * signature.height / signature.width;
      const margin = 42;
      const x = position === "left" ? margin : position === "right" ? pageSize.width - width - margin : (pageSize.width - width) / 2;
      page.drawImage(signature, {
        x: Math.max(0, Math.min(x, pageSize.width - width)),
        y: Math.min(55, Math.max(0, pageSize.height - height - 12)),
        width,
        height,
      });
      await authorizeToolUsage();
      downloadPdf(await pdf.save(), file.name.replace(/\.pdf$/i, "") + "-signed.pdf");
      setMessage("Your signed PDF has been downloaded. This adds a visible signature image; it is not a certificate-based digital signature.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't add the signature to this PDF.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" id="pdf-sign-tool">
    <h2>Sign a PDF</h2>
    <p>Draw your signature, choose a page and add it to your PDF. The file is processed in your browser.</p>
    <label className="field-label" htmlFor="sign-pdf-file">Choose a PDF</label>
    <input id="sign-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <label className="field-label" htmlFor="sign-page-number">Page number</label>
    <input id="sign-page-number" type="number" min="1" value={pageNumber} onChange={(event) => setPageNumber(event.target.value)} />
    <label className="field-label" htmlFor="sign-position">Signature position</label>
    <select id="sign-position" value={position} onChange={(event) => setPosition(event.target.value as Position)}>
      <option value="left">Bottom left</option>
      <option value="center">Bottom centre</option>
      <option value="right">Bottom right</option>
    </select>
    <label className="field-label">Draw your signature below</label>
    <canvas
      ref={canvasRef}
      width={720}
      height={180}
      aria-label="Draw your signature in this area"
      onPointerDown={startDrawing}
      onPointerMove={draw}
      onPointerUp={stopDrawing}
      onPointerCancel={stopDrawing}
      onPointerLeave={stopDrawing}
      style={{ display: "block", width: "100%", maxWidth: 720, height: "auto", minHeight: 110, border: "1px solid #cbd1e2", borderRadius: 12, background: "#fff", touchAction: "none", cursor: "crosshair" }}
    />
    <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
      <button type="button" onClick={clearSignature} disabled={!hasSignature || busy}>Clear signature</button>
      <button type="button" onClick={signPdf} disabled={!file || !hasSignature || busy}>{busy ? "Adding signature…" : "Sign and download PDF"}</button>
    </div>
    {message && <p className="success" role="status">{message}</p>}
    <p className="purchase-note">This tool places a visible signature image on the selected page. It does not verify identity, create a tamper-evident digital certificate or replace a legally required signing service.</p>
  </section>;
}
