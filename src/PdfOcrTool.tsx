import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import * as pdfjsLib from "pdfjs-dist";
import { createWorker } from "tesseract.js";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

function saveText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfOcrTool() {
  const [file, setFile] = useState<File | null>(null);
  const [language, setLanguage] = useState("eng");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [message, setMessage] = useState("");

  async function recognise() {
    if (!file || busy) return;
    setBusy(true);
    setProgress("Opening PDF…");
    setMessage("");
    let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
    try {
      const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      if (pdf.numPages > 100) throw new Error("For reliability, OCR is limited to 100 pages per run. Split this PDF and process the smaller files separately.");
      worker = await createWorker(language);
      const pages: string[] = [];
      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
        setProgress(`Recognising page ${pageNumber} of ${pdf.numPages}…`);
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 2 });
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Your browser could not prepare a page for OCR.");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvasContext: context, viewport }).promise;
        const result = await worker.recognize(canvas);
        pages.push(`--- Page ${pageNumber} ---\n${result.data.text.trim()}`);
        canvas.width = 0;
        canvas.height = 0;
      }
      const base = file.name.replace(/\.pdf$/i, "") || "LedgerLift-OCR";
      await authorizeToolUsage();
      saveText(pages.join("\n\n"), `${base}-OCR.txt`);
      setMessage(`OCR complete. Text from ${pdf.numPages} page(s) has been downloaded as a text file. Check names, figures and dates against the original because OCR can make mistakes.`);
      setProgress("");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't recognise text in this PDF.");
      setProgress("");
    } finally {
      if (worker) await worker.terminate();
      setBusy(false);
    }
  }

  return <section className="panel pdf-ocr-panel" id="pdf-ocr-tool">
    <h2>OCR PDF — extract text from scanned documents</h2>
    <p>Recognise text in scanned or image-based PDF pages and download the result as a text file. Processing happens in your browser. OCR is not perfect, so check every important detail against the original.</p>
    <label className="field-label" htmlFor="pdf-ocr-file">Choose a scanned PDF</label>
    <input id="pdf-ocr-file" type="file" accept="application/pdf,.pdf" onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); setProgress(""); }} />
    <label className="field-label" htmlFor="pdf-ocr-language">Document language</label>
    <select id="pdf-ocr-language" value={language} onChange={event => setLanguage(event.target.value)} disabled={busy}>
      <option value="eng">English</option>
    </select>
    <button type="button" disabled={!file || busy} onClick={recognise}>{busy ? "Recognising text…" : "Recognise text and download"}</button>
    {progress && <p role="status">{progress}</p>}
    {message && <p className={message.startsWith("OCR complete") ? "success" : "error"} role="status">{message}</p>}
  </section>;
}
