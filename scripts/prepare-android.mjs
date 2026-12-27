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

if (!manifest.includes("android.permission.INTERNET")) {
  manifest = manifest.replace(
    /<application\b/,
    '    <uses-permission android:name="android.permission.INTERNET" />\n    <application'
  );
}

if (!manifest.includes("com.android.vending.BILLING")) {
  manifest = manifest.replace(
    /<application\b/,
    '    <uses-permission android:name="com.android.vending.BILLING" />\n    <application'
  );
}

const deepLinkFilter = "\n            <intent-filter>\n                <action android:name=\"android.intent.action.VIEW\" />\n                <category android:name=\"android.intent.category.DEFAULT\" />\n                <category android:name=\"android.intent.category.BROWSABLE\" />\n                <data android:scheme=\"com.ledgerlift.app\" android:host=\"login-callback\" />\n            </intent-filter>";

if (!manifest.includes('android:scheme="com.ledgerlift.app"')) {
  const activityPattern = /(<activity\b[^>]*android:name="[^"]*MainActivity"[^>]*>)([\s\S]*?)(<\/activity>)/m;
  if (!activityPattern.test(manifest)) {
    throw new Error("Could not locate MainActivity to register Supabase sign-in links.");
  }
  manifest = manifest.replace(
    activityPattern,
    (_match, open, body, close) => open + body + deepLinkFilter + "\n        " + close
  );
}

await writeFile(manifestPath, manifest);

let variables = await readFile(variablesPath, "utf8");
const sdkSettings = [
  ["compileSdkVersion", 36],
  ["targetSdkVersion", 36],
];

for (const [name, version] of sdkSettings) {
  const pattern = new RegExp("(^\\s*" + name + "\\s*=\\s*)\\d+", "m");
  if (!pattern.test(variables)) {
    throw new Error("Could not find " + name + " in android/variables.gradle.");
  }
  variables = variables.replace(pattern, "$1" + version);
}

await writeFile(variablesPath, variables);

console.log("LedgerLift configured with stable Android API 36, Play target SDK 36, billing permission and sign-in links.");
