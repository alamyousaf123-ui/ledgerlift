# LedgerLift Android release preparation

This branch is deliberately separate from the website's `main` branch.

- Website production remains built from `main` and continues to use Stripe Checkout.
- Android is built with Capacitor and Google Play Billing.
- Android credit balances are isolated in `android_credit_balances` and `android_credit_transactions`.
- Website Stripe credits remain in `credit_balances` and `credit_transactions`.
- Both clients use the same Supabase Auth account, but credits are not transferable between platforms.
- Google Play purchase tokens are verified server-side and only their one-way hashes are persisted for idempotency.

## QA build

Push to `playstore/android-prep` or run the **LedgerLift Android QA build** workflow manually. GitHub Actions creates the native Android project, syncs Capacitor plugins, applies API 36 and deep-link settings, builds a debug APK and stores it as an artifact.

A debug APK is for device testing, not a Play Store submission. A signed release AAB, Play Console app, store product configuration, Play service account, policy declarations and real-device purchase tests are still required.

## Server configuration still required

The Android purchase API requires these Vercel server-side environment variables before it can verify purchases:

- `GOOGLE_PLAY_PACKAGE_NAME=com.ledgerlift.app`
- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (Google Play Developer API service account JSON)
- Existing `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`

Never put the Supabase service-role key or Google service-account JSON in the Android app or GitHub source.
