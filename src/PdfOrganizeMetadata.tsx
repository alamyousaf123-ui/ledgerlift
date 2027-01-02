import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";

function downloadPdf(bytes: Uint8Array, filename: string) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const blob = new Blob([safe.buffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfOrganizeMetadata() {
  const [orderFile, setOrderFile] = useState<File | null>(null);
  const [order, setOrder] = useState("");
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");
  const [metaFile, setMetaFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [subject, setSubject] = useState("");
  const [keywords, setKeywords] = useState("");
  const [metaBusy, setMetaBusy] = useState(false);
  const [metaMessage, setMetaMessage] = useState("");

  async function reorderPages() {
    if (!orderFile || orderBusy) return;
    setOrderBusy(true);
    setOrderMessage("");
    try {
      const source = await PDFDocument.load(await orderFile.arrayBuffer());
      const count = source.getPageCount();
      const values = order.split(",").map((value) => Number(value.trim()));
      if (values.length !== count || values.some((value) => !Number.isInteger(value) || value < 1 || value > count) || new Set(values).size !== count) {
        throw new Error(`Enter every page number once, from 1 to ${count}, separated by commas.`);
      }
      const output = await PDFDocument.create();
      const pages = await output.copyPages(source, values.map((value) => value - 1));
      pages.forEach((page) => output.addPage(page));
      await authorizeToolUsage();
      downloadPdf(await output.save(), "LedgerLift-organised.pdf");
      setOrderMessage("Your pages have been rearranged and downloaded.");
    } catch (error) {
      setOrderMessage(error instanceof Error ? error.message : "We couldn't organise this PDF.");
    } finally {
      setOrderBusy(false);
    }
  }

  async function updateMetadata() {
    if (!metaFile || metaBusy) return;
    setMetaBusy(true);
    setMetaMessage("");
    try {
      const doc = await PDFDocument.load(await metaFile.arrayBuffer());
      if (title.trim()) doc.setTitle(title.trim());
      if (author.trim()) doc.setAuthor(author.trim());
      if (subject.trim()) doc.setSubject(subject.trim());
      if (keywords.trim()) doc.setKeywords(keywords.split(",").map((word) => word.trim()).filter(Boolean));
      const output = await doc.save();
      await authorizeToolUsage();
      downloadPdf(output, "LedgerLift-metadata-updated.pdf");
      setMetaMessage("Your PDF metadata has been updated and downloaded.");
    } catch {
      setMetaMessage("We couldn't update this PDF. Check that it is valid and not password-protected.");
    } finally {
      setMetaBusy(false);
    }
  }

  return <><section className="panel organise-panel" id="organise-pdf-tool">
    <h2>Organise PDF pages</h2>
    <p>Rearrange every page by entering the page numbers in the order you want. For example, 3, 1, 2 moves page 3 to the front. Each page must appear exactly once.</p>
    <label className="field-label" htmlFor="organise-pdf-file">Choose a PDF to organise</label>
    <input id="organise-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setOrderFile(event.target.files?.[0] ?? null); setOrder(""); setOrderMessage(""); }} />
    <label className="field-label" htmlFor="organise-page-order">New page order (for example: 3, 1, 2)</label>
    <input id="organise-page-order" type="text" value={order} placeholder="3, 1, 2" onChange={(event) => setOrder(event.target.value)} />
    <button type="button" disabled={!orderFile || !order.trim() || orderBusy} onClick={reorderPages}>{orderBusy ? "Organising..." : "Reorder and download PDF"}</button>
    {orderMessage && <p className="success" role="status">{orderMessage}</p>}
  </section>

  <section className="panel metadata-panel" id="pdf-metadata-tool">
    <h2>Edit PDF document details</h2>
    <p>Add or update the document title, author, subject and keywords stored in the PDF file. Leave a field blank to keep its existing value.</p>
    <label className="field-label" htmlFor="metadata-pdf-file">Choose a PDF</label>
    <input id="metadata-pdf-file" type="file" accept="application/pdf,.pdf" onChange={(event) => { setMetaFile(event.target.files?.[0] ?? null); setMetaMessage(""); }} />
    <label className="field-label" htmlFor="pdf-title">Title</label>
    <input id="pdf-title" type="text" value={title} onChange={(event) => setTitle(event.target.value)} />
    <label className="field-label" htmlFor="pdf-author">Author</label>
    <input id="pdf-author" type="text" value={author} onChange={(event) => setAuthor(event.target.value)} />
    <label className="field-label" htmlFor="pdf-subject">Subject</label>
    <input id="pdf-subject" type="text" value={subject} onChange={(event) => setSubject(event.target.value)} />
    <label className="field-label" htmlFor="pdf-keywords">Keywords (separate with commas)</label>
    <input id="pdf-keywords" type="text" value={keywords} onChange={(event) => setKeywords(event.target.value)} />
    <button type="button" disabled={!metaFile || metaBusy || ![title, author, subject, keywords].some((value) => value.trim())} onClick={updateMetadata}>{metaBusy ? "Updating..." : "Update PDF details"}</button>
    {metaMessage && <p className="success" role="status">{metaMessage}</p>}
  </section></>;
}
