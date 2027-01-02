import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

function savePdf(bytes: Uint8Array) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "LedgerLift-document.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function TextToPdfTool() {
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function convert() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const source = await file.text();
      const pdf = await PDFDocument.create();
      const font = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const pageWidth = 595.28, pageHeight = 841.89, margin = 48;
      const fontSize = 10, lineHeight = 14, maxWidth = pageWidth - margin * 2;
      let page = pdf.addPage([pageWidth, pageHeight]);
      let y = pageHeight - margin;
      const title = file.name.slice(0, 100);
      page.drawText(title, { x: margin, y, size: 15, font: bold, color: rgb(0.09, 0.15, 0.33), maxWidth });
      y -= 30;

      const paragraphs = source.replace(/\r\n?/g, "\n").split("\n");
      for (const paragraph of paragraphs) {
        const words = paragraph.split(/\s+/);
        let line = "";
        const lines: string[] = [];
        for (const word of words) {
          const candidate = line ? line + " " + word : word;
          if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) line = candidate;
          else {
            if (line) lines.push(line);
            if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) line = word;
            else {
              let chunk = "";
              for (const character of word) {
                if (font.widthOfTextAtSize(chunk + character, fontSize) > maxWidth && chunk) {
                  lines.push(chunk);
                  chunk = character;
                } else chunk += character;
              }
              line = chunk;
            }
          }
        }
        if (line) lines.push(line);
        if (!lines.length) lines.push(" ");
        for (const text of lines) {
          if (y < margin + lineHeight) {
            page = pdf.addPage([pageWidth, pageHeight]);
            y = pageHeight - margin;
          }
          page.drawText(text, { x: margin, y, size: fontSize, font, color: rgb(0.15, 0.18, 0.24), maxWidth });
          y -= lineHeight;
        }
        y -= 5;
      }
      await authorizeToolUsage();
      savePdf(await pdf.save());
      setMessage(`Converted your document into a ${pdf.getPageCount()}-page PDF. Text and basic line breaks are retained; original spreadsheet or document styling is not.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't convert this file.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel text-to-pdf-panel" id="text-to-pdf-tool">
    <h2>Text or CSV to PDF</h2>
    <p>Convert a plain-text (.txt) or CSV (.csv) file into a paginated PDF. Text is laid out for printing; spreadsheet formulas, columns and original formatting are not preserved.</p>
    <label className="field-label" htmlFor="text-to-pdf-file">Choose a TXT or CSV file</label>
    <input id="text-to-pdf-file" type="file" accept=".txt,.csv,text/plain,text/csv" onChange={event => { setFile(event.target.files?.[0] ?? null); setMessage(""); }} />
    {file && <p>Selected: {file.name}</p>}
    <button type="button" disabled={!file || busy} onClick={convert}>{busy ? "Creating PDF..." : "Convert to PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
