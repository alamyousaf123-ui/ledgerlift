import { useEffect, useState } from 'react';
import { createClient, type User } from '@supabase/supabase-js';
import * as pdfjsLib from 'pdfjs-dist';
import * as XLSX from 'xlsx';
import { extractInvoiceFields } from './extract';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null;

type Fields = {
  invoiceNumber: string;
  invoiceDate: string;
  supplier: string;
  total: string;
};

const empty: Fields = {
  invoiceNumber: '',
  invoiceDate: '',
  supplier: '',
  total: ''
};

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [fields, setFields] = useState<Fields>(empty);
  const [status, setStatus] = useState(
    'Choose a text-based PDF invoice to begin.'
  );
  const [busy, setBusy] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [email, setEmail] = useState('');
  const [authStatus, setAuthStatus] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  async function signIn() {
    if (!supabase) {
      setAuthStatus('Authentication is not configured.');
      return;
    }

    if (!email.trim()) {
      setAuthStatus('Please enter your email address.');
      return;
    }

    setAuthBusy(true);
    setAuthStatus('');

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          emailRedirectTo: window.location.origin
        }
      });

      if (error) throw error;

      setAuthStatus(
        'Login link sent. Check your email and tap the link to sign in.'
      );
    } catch (error: any) {
      setAuthStatus(
        error?.message || 'Could not send the login email.'
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;

    const { error } = await supabase.auth.signOut();

    if (error) {
      setAuthStatus(error.message);
    } else {
      setAuthStatus('You have signed out.');
    }
  }

  async function processFile(f?: File) {
    if (!f) return;

    if (
      f.type !== 'application/pdf' &&
      !f.name.toLowerCase().endsWith('.pdf')
    ) {
      setStatus('Please choose a PDF file.');
      return;
    }

    if (f.size > 10 * 1024 * 1024) {
      setStatus('File is larger than the 10 MB prototype limit.');
      return;
    }

    setFile(f);
    setBusy(true);
    setStatus('Reading PDF text in your browser…');

    try {
      const data = new Uint8Array(await f.arrayBuffer());
      const pdf = await pdfjsLib.getDocument({ data }).promise;

      let text = '';

      for (let p = 1; p <= pdf.numPages; p++) {
        const page = await pdf.getPage(p);
        const content = await page.getTextContent();

        text += content.items
          .map((item: any) => 'str' in item ? item.str : '')
          .join(' ') + '\n';
      }

      const extracted = extractInvoiceFields(text);
      setFields(extracted);

      setStatus(
        'Extraction finished. Check every field carefully before exporting. Scanned PDFs may return empty results.'
      );
    } catch {
      setStatus(
        'Could not read this PDF. Try another text-based PDF.'
      );
    } finally {
      setBusy(false);
    }
  }

  function exportExcel() {
    const sheet = XLSX.utils.json_to_sheet([{
      'Invoice number': fields.invoiceNumber,
      'Invoice date': fields.invoiceDate,
      Supplier: fields.supplier,
      Total: fields.total
    }]);

    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Invoice');
    XLSX.writeFile(book, 'ledgerlift-invoice.xlsx');
  }

  const update = (key: keyof Fields, value: string) =>
    setFields(prev => ({ ...prev, [key]: value }));

  return (
    <main>
      <header>
        <div className="brand">LedgerLift</div>
        <span>Invoice to Excel</span>
      </header>

      <section className="panel">
        <h2>Customer account</h2>

        {user ? (
          <>
            <p>Signed in as: {user.email}</p>
            <button onClick={signOut}>Sign out</button>
          </>
        ) : (
          <>
            <p>Sign in using a secure link sent to your email.</p>

            <label className="field">
              Email address
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </label>

            <button onClick={signIn} disabled={authBusy}>
              {authBusy ? 'Sending…' : 'Email me a login link'}
            </button>
          </>
        )}

        <p className="status">{authStatus}</p>
      </section>

      <section className="hero">
        <p className="eyebrow">DOCUMENT WORKFLOW, MADE SIMPLER</p>
        <h1>Turn invoice PDFs into spreadsheet data.</h1>
        <p>
          Upload a text-based PDF, review the extracted details,
          then export an Excel file.
        </p>
      </section>

      <section className="panel">
        <h2>1. Upload an invoice</h2>

        <label className="upload">
          {busy ? 'Processing…' : 'Choose PDF invoice'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={busy}
            onChange={e => processFile(e.target.files?.[0])}
          />
        </label>

        <p className="status">{status}</p>

        {file && (
          <p className="filename">Selected: {file.name}</p>
        )}
      </section>

      <section className="panel">
        <h2>2. Review extracted details</h2>

        <p className="hint">
          Extraction is a best-effort prototype. Verify all
          values against the original invoice.
        </p>

        {(
          [
            ['invoiceNumber', 'Invoice number'],
            ['invoiceDate', 'Invoice date'],
            ['supplier', 'Supplier'],
            ['total', 'Total']
          ] as const
        ).map(([key, label]) => (
          <label className="field" key={key}>
            {label}
            <input
              value={fields[key]}
              onChange={e => update(key, e.target.value)}
              placeholder={label}
            />
          </label>
        ))}

        <button onClick={exportExcel} disabled={!file || busy}>
          Export Excel
        </button>
      </section>

      <footer>
        Prototype only · No payment processing · Do not upload confidential documents
      </footer>
    </main>
  );
}
