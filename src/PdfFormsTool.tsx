import { useState } from "react";
import { authorizeToolUsage } from "./authorizeToolUsage";
import { PDFDocument } from "pdf-lib";

type FieldInfo = { name: string; kind: "text" | "checkbox" | "unsupported" };

function download(bytes: Uint8Array, filename: string) {
  const safe = new Uint8Array(bytes.byteLength);
  safe.set(bytes);
  const url = URL.createObjectURL(new Blob([safe.buffer], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PdfFormsTool() {
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<FieldInfo[]>([]);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function inspect(selected: File | null) {
    setFile(selected); setFields([]); setValues({}); setMessage("");
    if (!selected) return;
    try {
      const doc = await PDFDocument.load(await selected.arrayBuffer());
      const form = doc.getForm();
      const found = form.getFields().map((field) => {
        const kind = field.constructor.name;
        return { name: field.getName(), kind: kind.includes("TextField") ? "text" as const : kind.includes("CheckBox") ? "checkbox" as const : "unsupported" as const };
      });
      setFields(found);
      if (!found.length) setMessage("No fillable PDF form fields were found in this document.");
      else if (found.some((field) => field.kind === "unsupported")) setMessage("Text fields and checkboxes are supported here. Other field types are listed but cannot be edited in this version.");
    } catch {
      setMessage("We couldn't read this PDF. Check that it is valid and not password-protected.");
    }
  }

  async function saveForm() {
    if (!file || busy || !fields.length) return;
    setBusy(true); setMessage("");
    try {
      const doc = await PDFDocument.load(await file.arrayBuffer());
      const form = doc.getForm();
      for (const field of fields) {
        if (field.kind === "text") {
          const value = String(values[field.name] ?? "");
          if (value) form.getTextField(field.name).setText(value);
        } else if (field.kind === "checkbox" && values[field.name] === true) {
          form.getCheckBox(field.name).check();
        } else if (field.kind === "checkbox" && values[field.name] === false) {
          form.getCheckBox(field.name).uncheck();
        }
      }
      if (flatten) form.flatten();
      await authorizeToolUsage();
      download(await doc.save(), "LedgerLift-form-completed.pdf");
      setMessage("Your completed PDF form has been downloaded.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't fill this PDF form.");
    } finally { setBusy(false); }
  }

  return <section className="panel form-tool-panel" id="pdf-form-filler">
    <h2>Fill PDF forms</h2>
    <p>Open a PDF with interactive form fields, fill in text boxes and tick boxes, then download a completed copy. Optionally flatten supported fields so their values become part of the page.</p>
    <label className="field-label" htmlFor="form-fill-file">Choose a fillable PDF</label>
    <input id="form-fill-file" type="file" accept="application/pdf,.pdf" onChange={(event) => void inspect(event.target.files?.[0] ?? null)} />
    {fields.map((field) => <div key={field.name}>
      <label className="field-label" htmlFor={`form-field-${field.name}`}>{field.name}</label>
      {field.kind === "text" ? <input id={`form-field-${field.name}`} type="text" value={String(values[field.name] ?? "")} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.value }))} /> :
       field.kind === "checkbox" ? <label><input id={`form-field-${field.name}`} type="checkbox" checked={Boolean(values[field.name])} onChange={(event) => setValues((current) => ({ ...current, [field.name]: event.target.checked }))} /> Tick this box</label> :
       <p className="purchase-note">This field type is not editable yet.</p>}
    </div>)}
    {fields.length > 0 && <label className="flatten-choice"><input type="checkbox" checked={flatten} onChange={(event) => setFlatten(event.target.checked)} /> Flatten supported form fields after filling</label>}
    <button type="button" disabled={!file || !fields.some((field) => field.kind !== "unsupported") || busy} onClick={saveForm}>{busy ? "Filling form..." : "Fill and download PDF"}</button>
    {message && <p className="success" role="status">{message}</p>}
  </section>;
}
