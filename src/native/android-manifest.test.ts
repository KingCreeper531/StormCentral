import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const manifest = readFileSync(path.resolve(import.meta.dirname, "../../android/app/src/main/AndroidManifest.xml"), "utf8");

describe("Android manifest", () => {
  it("keeps the app's data (the signed-in session among it) out of device backups", () => {
    const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? "";
    expect(application).toMatch(/android:allowBackup="false"/);
  });

  it("keeps the keys for warnings on one phone, also when a new one takes over the old one's data", () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "../../android/app", file), "utf8");
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    const rules = read("src/main/res/xml/data_extraction_rules.xml");
    // The file's name as Android has it: the app's, and what PushState.java adds.
    const [app, end] = [/applicationId "([\w.]+)"/.exec(read("build.gradle"))?.[1], /getSharedPreferences\(ctx\.getPackageName\(\) \+ "([\w.]+)"/.exec(read("src/main/java/io/github/kingcreeper531/stormcentral/PushState.java"))?.[1]];
    expect(read("build.gradle")).not.toContain("applicationIdSuffix");
    for (const part of ["cloud-backup", "device-transfer"]) expect(new RegExp(`<${part}>([\\s\\S]*?)</${part}>`).exec(rules)?.[1]?.trim(), part).toBe(`<exclude domain="sharedpref" path="${app}${end}.xml" />`);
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
