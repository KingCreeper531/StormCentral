import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const manifest = readFileSync(path.resolve(import.meta.dirname, "../../android/app/src/main/AndroidManifest.xml"), "utf8");

describe("Android manifest", () => {
  it("keeps the app's data (the signed-in session among it) out of device backups", () => {
    const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? "";
    expect(application).toMatch(/android:allowBackup="false"/);
  });

  it("takes messages from Google Play services only", () => {
    const receiver = /<receiver\b(?=[^>]*"\.PushReceiver")[^>]*>[\s\S]*?<\/receiver>/.exec(manifest)?.[0] ?? "";
    // Only Google's services may send with it (theirs is a signature permission).
    expect(receiver).toMatch(/android:permission="com\.google\.android\.c2dm\.permission\.SEND"/);
    expect(receiver).toContain("com.google.android.c2dm.intent.RECEIVE");
    expect(receiver).toContain("com.google.android.c2dm.intent.REGISTRATION");
    expect(manifest).toMatch(/<queries>[\s\S]*<package android:name="com\.google\.android\.gms" \/>[\s\S]*<\/queries>/);
  });
});
