# Release status

Status: DEVELOPMENT PREVIEW — NOT YET CLEARED FOR A FULL PUBLIC FEATURE LAUNCH.

## Verified in the current development workflow
- The `feature/merge-pdf` branch has a Vercel preview deployment for commit `13a9ed9f5b31fcfc44bfdb7204531399dc945ea5` marked READY.
- Recent commits add the spreadsheet-to-PDF tool, image-format support, CSV/HTML export hardening and invoice workbook preparation before paid credit deduction.
- Supabase credit tables have row-level security enabled; credit RPC execution is restricted to the service role.
- The Stripe webhook verifies the Stripe signature, accepts live-mode paid checkout sessions only, validates GBP package amounts, and awards credits through an idempotent database function.

## Still required before public launch
1. Browser-test every major tool on Android Chrome and desktop with representative valid, malformed, large and multi-page files.
2. Test the complete free-export and paid-credit journeys, including Stripe live webhook delivery, retry/idempotency, email sign-in, balance refresh and one-time credit deduction. Do not use a real customer charge as a test.
3. Confirm the production environment variables and Stripe webhook endpoint configuration without exposing secret values.
4. Review privacy, analytics consent, retention/deletion, terms, refund/support details and UK tax obligations.
5. Check accessibility, mobile layout, upload/error states, performance and SEO indexing.
6. Review preview results and explicitly approve any production promotion.

## Known product limitations
- Invoice field extraction is heuristic and must be checked against the original invoice.
- OCR is English-focused and can make recognition errors.
- Text-based PDF exports do not preserve source layout.
- Spreadsheet-to-PDF currently exports basic values from one worksheet and does not preserve formulas, charts or images.
- Structural optimisation may not reduce every PDF.
- Visual markup is not secure redaction.
- Password-protected PDF handling, PDF/A and digital signatures are not implemented.
- Full Smallpdf feature parity has not been achieved.

A READY deployment is a successful build, not a completed end-to-end QA sign-off.
