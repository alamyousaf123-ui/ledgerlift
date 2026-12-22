# LedgerLift prototype

This is a starter prototype for invoice PDF text extraction and Excel export. It is **not production-ready** and does not include Stripe integration, user accounts, credit tracking, OCR for scanned PDFs, secure server-side processing, or the wider PDF conversion suite.

## Run locally (requires Node.js 20+)

```bash
npm install
npm run dev
```

To check a production build:

```bash
npm run build
```

## Important limitations

- Extraction uses simple text heuristics and will not reliably understand every invoice layout.
- Scanned/image-only PDFs need OCR, which is not included.
- Verify every extracted field before relying on it.
- Do not upload confidential or sensitive documents to this prototype.
- No payment links are connected. Stripe test products are not connected to this app.
