import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import * as XLSX from "xlsx";

function downloadPdf(bytes: Uint8Array) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "LedgerLift-spreadsheet.pdf";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function wrapCell(value: string, maxChars: number, maxLines = 3) {
  const words = value.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? line + " " + word : word;
    if (candidate.length <= maxChars) line = candidate;
    else {
      if (line) lines.push(line);
      line = word.length > maxChars ? word.slice(0, Math.max(1, maxChars - 1)) + "…" : word;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

export default function SpreadsheetToPdfTool() {
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState("");
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);

  async function loadFile(selected: File | null) {
    setFile(selected);
    setWorkbook(null);
    setSheetNames([]);
    setSheet("");
    setMessage("");
    if (!selected) return;
    try {
      const parsed = XLSX.read(await selected.arrayBuffer(), { type: "array" });
      setWorkbook(parsed);
      setSheetNames(parsed.SheetNames);
      setSheet(parsed.SheetNames[0] ?? "");
    } catch {
      setMessage("We couldn't read this spreadsheet. Please choose a valid Excel or CSV file.");
    }
  }

  async function convert() {
    if (!workbook || !sheet || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[sheet], {
        header: 1, raw: false, defval: ""
      }).map(row => row.map(value => String(value ?? "").replace(/[\r\n]+/g, " ")));
      if (!rows.length || !rows.some(row => row.some(cell => cell.trim()))) {
        throw new Error("This sheet is empty.");
      }
      const pdf = await PDFDocument.create();
      const regular = await pdf.embedFont(StandardFonts.Helvetica);
      const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
      const pageW = 841.89, pageH = 595.28, margin = 28;
      const usableW = pageW - margin * 2;
      const columnCount = Math.max(1, Math.min(12, ...[rows.reduce((widest, row) => Math.max(widest, row.length), 0)]));
      const colW = usableW / columnCount;
      const fontSize = columnCount > 8 ? 6 : columnCount > 5 ? 7 : 8;
      const maxChars = Math.max(5, Math.floor(colW / (fontSize * 0.52)));
      let page = pdf.addPage([pageW, pageH]);
      let y = pageH - margin;
      const drawTitle = () => {
        page.drawText(file?.name.slice(0, 100) ?? "Spreadsheet", {
          x: margin, y, size: 13, font: bold, color: rgb(0.12, 0.18, 0.3)
        });
        y -= 25;
      };
      const cellsFor = (row: string[]) => Array.from({ length: columnCount }, (_, index) => row[index] ?? "");
      const drawRow = (row: string[], header: boolean) => {
        const cells = cellsFor(row);
        const wrapped = cells.map(cell => wrapCell(cell, maxChars));
        const rowH = Math.max(20, ...wrapped.map(lines => lines.length * (fontSize + 2) + 8));
        if (y - rowH < margin) {
          page = pdf.addPage([pageW, pageH]);
          y = pageH - margin;
          if (!header) {
            drawTitle();
            drawRow(rows[0], true);
          }
        }
        cells.forEach((_, index) => {
          const x = margin + index * colW;
          page.drawRectangle({
            x, y: y - rowH, width: colW, height: rowH,
            color: header ? rgb(0.9, 0.93, 0.97) : undefined,
            borderColor: rgb(0.78, 0.81, 0.85), borderWidth: 0.4
          });
          wrapped[index].forEach((line, lineIndex) => {
            page.drawText(line, {
              x: x + 3, y: y - 10 - lineIndex * (fontSize + 2),
              size: fontSize, font: header ? bold : regular,
              color: rgb(0.12, 0.15, 0.2), maxWidth: colW - 6
            });
          });
        });
        y -= rowH;
      };
      drawTitle();
      rows.forEach((row, index) => drawRow(row, index === 0));
      await authorizeToolUsage();
      downloadPdf(await pdf.save());
      setMessage(`Converted ${rows.length} rows from “${sheet}” into a PDF. Basic cell values are retained; formulas, styling, charts, images and exact print layout are not.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't convert this spreadsheet.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel" id="spreadsheet-to-pdf-tool">
    <h2>Excel or CSV to PDF</h2>
    <p>Convert a spreadsheet sheet into a paginated PDF table. Choose the worksheet you want to export. Basic cell values are retained; Excel formatting, formulas, charts and images are not.</p>
    <label className="field-label" htmlFor="spreadsheet-to-pdf-file">Choose an Excel or CSV file</label>
    <input id="spreadsheet-to-pdf-file" type="file" accept=".xlsx,.xls,.csv" onChange={event => void loadFile(event.target.files?.[0] ?? null)} />
    {file && <p>Selected: {file.name}</p>}
    {sheetNames.length > 0 && <>
      <label className="field-label" htmlFor="spreadsheet-to-pdf-sheet">Worksheet</label>
      <select id="spreadsheet-to-pdf-sheet" value={sheet} onChange={event => setSheet(event.target.value)}>
        {sheetNames.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
    </>}
    <button type="button" disabled={!workbook || !sheet || busy} onClick={convert}>{busy ? "Creating PDF..." : "Convert spreadsheet to PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
