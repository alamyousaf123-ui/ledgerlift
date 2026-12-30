# LedgerLift

LedgerLift is a browser-based PDF invoice extraction and document-conversion workspace. The main invoice workflow extracts invoice number, invoice date, supplier, total and currency from PDF files and exports the reviewed result to Excel.

## Current capabilities on the development branch

- PDF invoice text extraction and Excel export.
- Browser OCR for scanned PDFs, with an editable/reviewable text export.
- PDF merge, split, page rotation, page extraction/deletion and page reordering.
- PDF crop, metadata editing, form filling for supported fields, text annotations and visual markup.
- PDF page numbering and watermark tools.
- PDF text-based exports to DOCX, PPTX, TXT, CSV, HTML and RTF.
- PDF pages to JPG/PNG.
- Image-to-PDF for common browser-decodable image formats.
- TXT/CSV-to-PDF and basic Excel/CSV-to-PDF table export.
- Structural PDF optimisation.
- Supabase magic-link authentication and Stripe one-off conversion credit flow.
- Vercel Web Analytics with an analytics consent flow.

## Important feature limitations

- Invoice extraction uses browser-side PDF text heuristics. Invoice layouts vary; users must verify every extracted value.
- OCR recognition can make mistakes and currently targets English.
- PDF-to-DOCX/PPTX/RTF and other text exports are content-oriented and do not recreate the original page layout.
- Excel/CSV-to-PDF exports basic cell values from one selected worksheet. It does not preserve formulas, charts, images or exact spreadsheet print layout.
- Image conversion depends on the browser's supported image decoders. Transparency in converted formats may be rendered against white.
- PDF optimisation is structural; it does not guarantee a smaller file or downsample embedded images.
- Visual markup is not secure redaction. Do not use it to conceal confidential content.
- PDF encryption/password removal, PDF/A compliance and digital signatures are not implemented.
- The broader feature set is not equivalent to full Smallpdf feature parity.

## Development

Requires Node.js 20+.

```bash
npm install
npm run dev
```

Run a production build:

```bash
npm run build
```

## Release and testing

Work is being developed on the `feature/merge-pdf` branch. A successful Vercel preview build confirms that the project compiles and bundles; it does not prove every tool works with real files or that the end-to-end payment journey has passed live testing.

Before production promotion, complete representative Android and desktop file tests, payment/webhook/credit tests, privacy and legal review, and end-to-end customer journey checks. Do not use production customer payments as a substitute for safe test cases.
