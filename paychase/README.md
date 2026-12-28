# PayChase MVP

An original invoice follow-up assistant for freelancers and small businesses in the UK and USA.

## Current prototype
- Dashboard for tracking outstanding, overdue and paid invoices.
- Add invoices manually and import a simple CSV file.
- Prepare a polite reminder email and open it in the user's email app for review.
- Export the invoice list to CSV.
- Demo data is clearly labelled and stored only in this browser.

## Not production-ready yet
- No customer accounts, cloud database, subscription billing or automated email sending.
- Do not enter real customer or financial data in this prototype.
- Before paid launch we must add authentication, tenant-isolated database access, secure backups, consent-based email integration, billing, privacy/terms and end-to-end tests.

## Run
```bash
npm install
npm run dev
npm run build
```
