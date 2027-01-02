import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import * as pdfjsLib from "pdfjs-dist";
import { Document, Packer, Paragraph, HeadingLevel } from "docx";
import pptxgen from "pptxgenjs";

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

type OutputType = "txt" | "csv" | "html" | "rtf" | "docx" | "pptx";

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function csvCell(value: string) {
  // Prevent spreadsheet applications from treating extracted PDF text as a formula.
  const first = value.trimStart()[0];
  const safeValue = first && "=+-@\t\r".includes(first) ? "'" + value : value;
  return '"' + safeValue.replace(/"/g, '""') + '"';
}
function htmlEscape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function rtfText(value: string) {
  return Array.from(value).map((character) => {
    const code = character.codePointAt(0) ?? 32;
    if (character === "\\" || character === "{" || character === "}") return "\\" + character;
    if (character === "\n") return "\\line ";
    if (code >= 32 && code <= 126) return character;
    const units = character.length === 2 ? [character.charCodeAt(0), character.charCodeAt(1)] : [character.charCodeAt(0)];
    return units.map((unit) => "\\u" + (unit > 32767 ? unit - 65536 : unit) + "?").join("");
  }).join("");
}

export default function PdfExportTools() {
  const [file, setFile] = useState<File | null>(null);
  const [format, setFormat] = useState<OutputType>("docx");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function exportPdf() {
    if (!file || busy) return;
    setBusy(true); setMessage("");
    let pdf: pdfjsLib.PDFDocumentProxy | null = null;
    try {
      pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
      const pages: string[] = [];
      for (let i = 1; i <= pdf.numPages; i += 1) {
        const page = await pdf.getPage(i);
        const content = await page.getTextContent();
        const text = content.items.map(item => "str" in item ? item.str : "").join(" ").replace(/[ \t]+/g, " ").trim();
        pages.push(text);
      }
      const base = file.name.replace(/\.pdf$/i, "") || "LedgerLift-export";
      if (format === "txt") {
        await authorizeToolUsage();
        saveBlob(new Blob([pages.map((p, i) => `--- Page ${i + 1} ---\n${p}`).join("\n\n")], { type: "text/plain;charset=utf-8" }), base + ".txt");
      } else if (format === "csv") {
        const rows = [["Page", "Extracted text"], ...pages.map((p, i) => [String(i + 1), p])];
        await authorizeToolUsage();
        saveBlob(new Blob([rows.map(row => row.map(csvCell).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }), base + ".csv");
      } else if (format === "html") {
        const body = pages.map((p, i) => `<section><h2>Page ${i + 1}</h2><p>${htmlEscape(p)}</p></section>`).join("\n");
        const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>${htmlEscape(base)}</title><body><main>${body}</main></body></html>`;
        await authorizeToolUsage();
        saveBlob(new Blob([html], { type: "text/html;charset=utf-8" }), base + ".html");
      } else if (format === "rtf") {
        const body = pages.map((page, index) => `{\\b Page ${index + 1}}\\par\\par ${rtfText(page)}\\par\\par`).join("\n");
        const rtf = `{\\rtf1\\ansi\\deff0 {\\fonttbl{\\f0 Arial;}}\\f0\\fs22 ${body}}`;
        await authorizeToolUsage();
        saveBlob(new Blob([rtf], { type: "application/rtf;charset=utf-8" }), base + ".rtf");
      } else if (format === "docx") {
        const children = pages.flatMap((p, i) => [new Paragraph({ text: `Page ${i + 1}`, heading: HeadingLevel.HEADING_1 }), new Paragraph(p || "[No selectable text on this page]")]);
        const doc = new Document({ sections: [{ children }] });
        await authorizeToolUsage();
        saveBlob(await Packer.toBlob(doc), base + ".docx");
      } else {
        const pptx = new pptxgen();
        pptx.layout = "LAYOUT_WIDE";
        pages.forEach((p, i) => {
          const slide = pptx.addSlide();
          slide.addText(`Page ${i + 1}`, { x: 0.5, y: 0.25, w: 12, h: 0.5, fontSize: 22, bold: true });
          slide.addText(p || "[No selectable text on this page]", { x: 0.6, y: 1, w: 12, h: 5.8, fontSize: 14, breakLine: false, valign: "top", margin: 0.1, fit: "shrink" });
        });
        const output = await pptx.write({ outputType: "blob" }) as Blob;
        await authorizeToolUsage();
        saveBlob(output, base + ".pptx");
      }
      setMessage(`Export complete: ${pdf.numPages} page(s) exported. Text-based conversion preserves extracted text, not the original PDF layout or images. Scanned pages may need OCR first.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't convert this PDF. Check that it is a valid, unencrypted file.");
    } finally {
      if (pdf) await pdf.destroy();
      setBusy(false);
    }
  }

  return <section className="panel pdf-export-panel" id="pdf-export-tools">
    <h2>Convert PDF to Word, PowerPoint, RTF, text, CSV or HTML</h2>
    <p>Extract selectable text from a PDF and export it in another format. The original PDF is processed in your browser. This text-based conversion does not recreate the exact page design, and scanned pages need OCR text first.</p>
    <label className="field-label" htmlFor="pdf-export-file">Choose a PDF</label>
    <input id="pdf-export-file" type="file" accept="application/pdf,.pdf" onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    <label className="field-label" htmlFor="pdf-export-format">Convert to</label>
    <select id="pdf-export-format" value={format} onChange={event => setFormat(event.target.value as OutputType)}>
      <option value="docx">Microsoft Word (.docx)</option>
      <option value="pptx">PowerPoint (.pptx)</option>
      <option value="rtf">Rich Text Format (.rtf)</option>
      <option value="txt">Plain text (.txt)</option>
      <option value="csv">CSV spreadsheet (.csv)</option>
      <option value="html">HTML webpage (.html)</option>
    </select>
    <button type="button" disabled={!file || busy} onClick={exportPdf}>{busy ? "Converting…" : "Convert and download"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
