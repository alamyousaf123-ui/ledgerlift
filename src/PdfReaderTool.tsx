import { useEffect, useRef, useState } from "react";
import * as pdfjsLib from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

export default function PdfReaderTool() {
  const [file, setFile] = useState<File | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [scale, setScale] = useState(1.15);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!file || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: { cancel: () => void } | null = null;
    setBusy(true);
    setMessage("");
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");
    if (!context) {
      setBusy(false);
      setMessage("PDF preview is not available in this browser.");
      return;
    }
    (async () => {
      try {
        const document = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
        if (cancelled) return;
        setPageCount(document.numPages);
        const safePage = Math.min(Math.max(pageNumber, 1), document.numPages);
        if (safePage !== pageNumber) setPageNumber(safePage);
        const page = await document.getPage(safePage);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvasContext: context, viewport });
        await (renderTask as any).promise;
      } catch {
        if (!cancelled) setMessage("We couldn't open this PDF. Check that it is a valid, unencrypted PDF.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
      try { renderTask?.cancel(); } catch { /* render already finished */ }
    };
  }, [file, pageNumber, scale]);

  return <section className="panel pdf-reader-panel" id="pdf-reader-tool">
    <h2>PDF reader and preview</h2>
    <p>Open a PDF in your browser, move between pages and adjust the preview size. Your file stays on your device.</p>
    <label className="field-label" htmlFor="pdf-reader-file">Choose a PDF to read</label>
    <input id="pdf-reader-file" type="file" accept="application/pdf,.pdf" onChange={event => { setFile(event.target.files?.[0] ?? null); setPageNumber(1); setPageCount(0); setMessage(""); }} />
    {file && <p className="reader-filename">{file.name}</p>}
    {file && <>
      <div className="reader-controls">
        <button type="button" disabled={busy || pageNumber <= 1} onClick={() => setPageNumber(value => Math.max(1, value - 1))}>Previous page</button>
        <span>Page {pageNumber}{pageCount ? ` of ${pageCount}` : ""}</span>
        <button type="button" disabled={busy || (pageCount > 0 && pageNumber >= pageCount)} onClick={() => setPageNumber(value => Math.min(pageCount || value + 1, value + 1))}>Next page</button>
      </div>
      <div className="reader-controls reader-zoom">
        <button type="button" disabled={scale <= 0.7} onClick={() => setScale(value => Math.max(0.7, Number((value - 0.15).toFixed(2))))}>− Zoom</button>
        <span>{Math.round(scale * 100)}%</span>
        <button type="button" disabled={scale >= 2} onClick={() => setScale(value => Math.min(2, Number((value + 0.15).toFixed(2))))}>+ Zoom</button>
      </div>
      {busy && <p role="status">Rendering page…</p>}
      {message && <p className="error" role="alert">{message}</p>}
      <div className="reader-canvas-wrap"><canvas ref={canvasRef} aria-label={`PDF page ${pageNumber}`} /></div>
    </>}
  </section>;
}
