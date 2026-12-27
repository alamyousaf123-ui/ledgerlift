# LedgerLift — Google Play listing draft

Status: draft for Play Console. Do not publish until the remaining checklist at the end is completed.

## Store title
LedgerLift: PDF Invoice to Excel

## Short description
Convert PDF invoices into Excel spreadsheets with invoice-field extraction.

## Full description
Turn PDF invoices into Excel spreadsheets with LedgerLift.

LedgerLift helps sole traders and small businesses turn PDF invoices into an editable spreadsheet. Select an invoice PDF, review the extracted information, and download an Excel file.

FEATURES
- Extract invoice number, invoice date, supplier, total and currency.
- Work with text-based PDF invoices and scanned PDFs using OCR.
- Review extracted values before downloading.
- Download the result as an Excel spreadsheet.
- Sign in with a secure email link.
- Purchase conversion credits through Google Play Billing.
- Manage your LedgerLift account and request account deletion.

IMPORTANT
OCR and document layouts can produce mistakes or missing values. Always check the extracted information against the original invoice before using it for bookkeeping, tax or payment decisions. LedgerLift does not provide accounting or tax advice and does not currently extract invoice line items.

CREDITS
Android conversion credits are purchased through Google Play Billing and are for use in the LedgerLift Android app only. Website credits are separate and cannot be transferred to or used in the Android app.

## Suggested Play Console metadata
- App category: Business
- Intended users: adults and business users
- Designed for children: No
- App type: Free download with consumable in-app credit purchases
- Package name: com.ledgerlift.app
- Product IDs:
  - ledgerlift_single_conversion
  - ledgerlift_10_conversions
  - ledgerlift_30_conversions

## Data Safety facts to verify in Play Console
- Email address is processed for account sign-in and account association.
- Account identifiers and credit/purchase transaction records are processed to provide the service and prevent duplicate fulfilment.
- Google Play processes the actual in-app payment. LedgerLift verifies the Google Play purchase token on its server; the raw token is not stored in the LedgerLift database.
- Invoice PDFs are processed locally by the conversion workflow and are not uploaded to LedgerLift servers by that workflow.
- Website analytics are separate from the Android app; Vercel Analytics is not started in the native app.
- Confirm the final disclosures against the exact SDK behaviour and current Data Safety questionnaire before submission.

## Public release blockers
- Add and verify the Google Play one-time products with the exact IDs above and prices.
- Create and grant a Google Play Developer API service account; store its JSON only as the encrypted Vercel server-side variable GOOGLE_PLAY_SERVICE_ACCOUNT_JSON.
- Complete the support email/contact details in the Privacy Policy, Terms and Play listing.
- Verify the Supabase email magic-link callback works on Android with com.ledgerlift.app://login-callback.
- Install and test the app on a real Android device, including sign-in, invoice conversion, download, account deletion and sandbox purchases.
- Create a signed release Android App Bundle (AAB) using a protected upload key.
- Add the final 512x512 app icon, feature graphic and genuine phone screenshots.
- Complete Play Console app content, Data Safety, content rating, privacy policy and account deletion declarations.
- Complete any closed-testing or production-access requirement that applies to the developer account.

A debug APK is for QA only and is not a Play Store release file.
