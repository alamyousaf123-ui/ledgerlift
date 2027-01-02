import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";

function download(bytes: Uint8Array, filename: string) {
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

export default function PdfOptimizeTool() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function optimize() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const pdf = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
      const bytes = await pdf.save({
        useObjectStreams: true,
        addDefaultPage: false,
        objectsPerTick: 50,
      });
      await authorizeToolUsage();
      download(bytes, file.name.replace(/\.pdf$/i, "") + "-optimised.pdf");
      const before = file.size;
      const after = bytes.byteLength;
      const change = before ? Math.round((1 - after / before) * 100) : 0;
      setMessage(after < before
        ? `Optimised PDF saved. File size changed from ${before.toLocaleString()} to ${after.toLocaleString()} bytes (${change}% smaller).`
        : `Optimised PDF saved. This file did not become smaller (${before.toLocaleString()} to ${after.toLocaleString()} bytes). No pages were rasterised.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't optimise this PDF. Check that it is valid and not password protected.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" id="pdf-optimise">
    <h2>Optimise PDF file</h2>
    <p>Re-save a PDF using compact object streams where possible. This is a safe structural optimisation, not image downsampling, and it may not reduce every file.</p>
    <label className="field-label" htmlFor="optimise-pdf-file">Choose a PDF</label>
    <input id="optimise-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <button type="button" onClick={optimize} disabled={!file || busy}>{busy ? "Optimising…" : "Optimise and download"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
