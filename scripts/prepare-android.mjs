import { access, readFile, writeFile } from "node:fs/promises";

const manifestPath = "android/app/src/main/AndroidManifest.xml";
const variablesPath = "android/variables.gradle";

try {
  await access(manifestPath);
  await access(variablesPath);
} catch {
  throw new Error("Android project is missing. Run npx cap add android first.");
}

let manifest = await readFile(manifestPath, "utf8");

if (!manifest.includes('android.permission.INTERNET')) {
  manifest = manifest.replace(
    /<application\\b/,
    '    <uses-permission android:name="android.permission.INTERNET" />\\n    <application'
  );
}

if (!manifest.includes('com.android.vending.BILLING')) {
  manifest = manifest.replace(
    /<application\\b/,
    '    <uses-permission android:name="com.android.vending.BILLING" />\\n    <application'
  );
}

const deepLinkFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="com.ledgerlift.app" android:host="login-callback" />
            </intent-filter>`;

if (!manifest.includes('android:scheme="com.ledgerlift.app"')) {
  const activityPattern = /(<activity\\b[^>]*android:name="[^"]*MainActivity"[^>]*>)([\\s\\S]*?)(<\\/activity>)/m;
  if (!activityPattern.test(manifest)) {
    throw new Error("Could not locate MainActivity to register Supabase sign-in links.");
  }
  manifest = manifest.replace(activityPattern, (_match, open, body, close) => `${open}${body}${deepLinkFilter}\\n        ${close}`);
}

await writeFile(manifestPath, manifest);

let variables = await readFile(variablesPath, "utf8");
for (const name of ["compileSdkVersion", "targetSdkVersion"]) {
  const pattern = new RegExp(`(\\\\b${name}\\\\s*=\\\\s*)\\\\d+`);
  if (!pattern.test(variables)) {
    throw new Error(`Could not find ${name} in android/variables.gradle.`);
  }
  variables = variables.replace(pattern, `$${1}36`);
}
await writeFile(variablesPath, variables);

console.log("LedgerLift Android manifest, sign-in link, Play Billing permission and API 36 target configured.");
