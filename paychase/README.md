# PayChase MVP

An original invoice follow-up assistant for freelancers and small businesses in the UK and USA.

## Current prototype
- Dashboard for tracking outstanding, overdue and paid invoices.
- Add invoices manually and import a simple CSV file.
- Prepare a polite reminder email and open it in the user's email app for review.
- Export the invoice list to CSV.
- Demo data is clearly labelled and stored only in this browser.

## Safety and production status
This is a **prototype preview**, not a live paid service. Do not enter real customer or financial data.
- No customer accounts, cloud database, subscription billing or automated email sending.
- Before paid launch: add authentication, tenant-isolated database access, secure backups, consent-based email integration, billing, privacy/terms, data export/deletion and end-to-end tests.
- Reminder messages are drafts; a human must review and send them.

## Run
```bash
npm install
npm run dev
npm run build
```
