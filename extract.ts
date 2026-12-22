export type InvoiceFields = { invoiceNumber: string; invoiceDate: string; supplier: string; total: string };
export function extractInvoiceFields(text: string): InvoiceFields {
  const clean = text.replace(/\\s+/g, ' ').trim();
  const pick = (patterns: RegExp[]) => { for (const re of patterns) { const m = clean.match(re); if (m?.[1]) return m[1].trim(); } return ''; };
  return {
    invoiceNumber: pick([/\\binvoice\\s*(?:number|no\\.?|#)\\s*[:#-]?\\s*([A-Z0-9-]+)/i]),
    invoiceDate: pick([/\\b(?:invoice\\s*)?date\\s*[:#-]?\\s*(\\d{1,2}[\\/.-]\\d{1,2}[\\/.-]\\d{2,4})/i]),
    supplier: pick([/^(.*?)(?=\\s+invoice\\b)/i]),
    total: pick([/\\b(?:total\\s+due|amount\\s+due|grand\\s+total|total)\\s*[:£$€]?\\s*([£$€]?\\s*[\\d,]+\\.\\d{2})/i])
  };
}
