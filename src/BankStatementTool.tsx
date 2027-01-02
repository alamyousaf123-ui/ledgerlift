import { useMemo, useState } from "react";
import * as XLSX from "xlsx";

type Transaction = {
  date: string;
  description: string;
  debit: string;
  credit: string;
  balance: string;
  status: string;
};

function normalise(value: unknown): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value ?? "").trim();
}

function key(value: unknown): string {
  return normalise(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function amount(value: unknown): string {
  const raw = normalise(value);
  if (!raw) return "";
  const negative = /^\(.*\)$/.test(raw) || /^\s*[-−]/.test(raw);
  let cleaned = raw.replace(/[£€$(),\s]/g, "").replace(/[−–]/g, "-");
  // Support both 1,234.56 and 1.234,56 / 1 234,56 statement formats.
  if (/^-?\d{1,3}(?:\.\d{3})+,\d{1,2}$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^-?\d+,\d{1,2}$/.test(cleaned) && !cleaned.includes(".")) {
    cleaned = cleaned.replace(",", ".");
  } else {
    cleaned = cleaned.replace(/,/g, "");
  }
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return raw;
  return (negative ? -Math.abs(parsed) : parsed).toFixed(2);
}

export default function BankStatementTool({ onConsumeCredit }: { onConsumeCredit: () => Promise<void> }) {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Transaction[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function importStatement() {
    if (!file || busy) return;
    setBusy(true);
    setMessage("");
    setRows([]);
    try {
      const bytes = await file.arrayBuffer();
      const workbook = XLSX.read(bytes, { type: "array", cellDates: true });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: false, defval: "" });
      if (grid.length < 2) throw new Error("The selected file does not contain transaction rows.");
      const headerPatterns = {
        date: /date|transactiondate|valuedate/,
        description: /description|details|narrative|payee|merchant|reference/,
        money: /debit|credit|moneyout|moneyin|paidout|paidin|withdrawal|deposit|amount/,
      };
      // Some bank exports put a title or account-details row above the headings.
      // Select the strongest row containing all three required heading groups.
      const scoredHeaders = grid.map((row, index) => {
        const cells = row.map(key);
        const score =
          Number(cells.some(cell => headerPatterns.date.test(cell))) +
          Number(cells.some(cell => headerPatterns.description.test(cell))) +
          Number(cells.some(cell => headerPatterns.money.test(cell)));
        return { index, score };
      }).filter(candidate => candidate.score === 3);
      const headerIndex = scoredHeaders.sort((a, b) => a.index - b.index)[0]?.index ?? -1;
      if (headerIndex < 0) throw new Error("We couldn't identify a row containing date, description and amount headings.");
      const headers = grid[headerIndex].map(key);
      const find = (patterns: RegExp[]) => headers.findIndex(h => patterns.some(p => p.test(h)));
      const dateCol = find([/^date$/, /dateoftransaction/, /transactiondate/, /valuedate/]);
      const descCol = find([/description/, /details/, /narrative/, /payee/, /merchant/, /reference/]);
      const debitCol = find([/^debit$/, /moneyout/, /paidout/, /withdrawal/]);
      const creditCol = find([/^credit$/, /moneyin/, /paidin/, /deposit/]);
      const amountCol = find([/^amount$/, /transactionamount/]);
      const balanceCol = find([/balance$/, /runningbalance/]);
      if (dateCol < 0 || descCol < 0 || (debitCol < 0 && creditCol < 0 && amountCol < 0)) {
        throw new Error("Required columns not found. Include a date, transaction description and debit/credit or amount column.");
      }
      const parsed = grid.slice(headerIndex + 1).filter(row => row.some(cell => normalise(cell))).map(row => {
        const rawAmount = amountCol >= 0 ? amount(row[amountCol]) : "";
        const signed = rawAmount ? Number(rawAmount) : NaN;
        const debitValue = debitCol >= 0 ? amount(row[debitCol]) : (Number.isFinite(signed) && signed < 0 ? signed : "");
        const debit = debitValue === "" ? "" : Math.abs(Number(debitValue)).toFixed(2);
        const creditValue = creditCol >= 0 ? amount(row[creditCol]) : (Number.isFinite(signed) && signed > 0 ? signed : "");
        const credit = creditValue === "" ? "" : Math.abs(Number(creditValue)).toFixed(2);
        const date = normalise(row[dateCol]);
        const description = descCol >= 0 ? normalise(row[descCol]) : "";
        const balance = balanceCol >= 0 ? amount(row[balanceCol]) : "";
        return { date, description, debit, credit, balance, status: date && description ? "Review" : "Needs review" };
      }).filter(row => row.date || row.description || row.debit || row.credit);
      if (!parsed.length) throw new Error("No transaction rows could be read.");
      setRows(parsed);
      setMessage(`Imported ${parsed.length} transaction(s). Check all values against your original bank statement.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We couldn't read this statement.");
    } finally {
      setBusy(false);
    }
  }

  async function exportStatement() {
    if (!rows.length || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const sheet = XLSX.utils.json_to_sheet(rows.map(row => ({
        "Date": row.date,
        "Description": row.description,
        "Money out": row.debit,
        "Money in": row.credit,
        "Balance": row.balance,
        "Review status": row.status,
      })));
      const book = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(book, sheet, "Transactions");
      const bytes = XLSX.write(book, { bookType: "xlsx", type: "array" });
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      await onConsumeCredit();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "LedgerLift-bank-statement.xlsx";
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("Bank statement spreadsheet exported. One credit was used. Check it against the original statement.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Export could not be authorised.");
    } finally {
      setBusy(false);
    }
  }

  const totals = useMemo(() => rows.reduce((sum, row) => ({
    debit: sum.debit + (Number(row.debit) || 0),
    credit: sum.credit + (Number(row.credit) || 0),
  }), { debit: 0, credit: 0 }), [rows]);

  return (
    <section className="panel" id="bank-statement-tool">
      <p className="eyebrow">FINANCE WORKSPACE</p>
      <h2>Bank statement to Excel</h2>
      <p>Import a bank statement in CSV, XLS or XLSX format and organise transaction dates, descriptions, money in, money out and balances into a reviewable spreadsheet.</p>
      <p><strong>Privacy:</strong> processing happens in your browser. Your original statement is not uploaded by this tool.</p>
      <label htmlFor="bank-statement-file">Choose bank statement</label>
      <input id="bank-statement-file" type="file" accept=".csv,.xls,.xlsx" onChange={event => { setFile(event.target.files?.[0] ?? null); setRows([]); setMessage(""); }} />
      {file && <p>Selected: {file.name}</p>}
      <button type="button" onClick={importStatement} disabled={!file || busy}>{busy ? "Processing…" : "Import transactions"}</button>
      {rows.length > 0 && <>
        <p>{rows.length} transactions · Money out: {totals.debit.toFixed(2)} · Money in: {totals.credit.toFixed(2)}</p>
        <div className="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Money out</th><th>Money in</th><th>Balance</th><th>Review</th></tr></thead><tbody>{rows.slice(0, 100).map((row, index) => <tr key={index}><td>{row.date}</td><td>{row.description}</td><td>{row.debit}</td><td>{row.credit}</td><td>{row.balance}</td><td>{row.status}</td></tr>)}</tbody></table></div>
        {rows.length > 100 && <p>Showing the first 100 rows. All {rows.length} transactions will be exported.</p>}
        <button type="button" onClick={exportStatement} disabled={busy}>{busy ? "Preparing export…" : "Download Excel statement (1 credit)"}</button>
      </>}
      {message && <p role="status">{message}</p>}
      <p className="fine-print">This tool organises statement data; it does not provide bookkeeping, reconciliation, tax or financial advice. Check every transaction and total against your original statement. Bank formats vary, so some files may need manual review.</p>
    </section>
  );
}
