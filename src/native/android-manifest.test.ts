import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const manifest = readFileSync(path.resolve(import.meta.dirname, "../../android/app/src/main/AndroidManifest.xml"), "utf8");

describe("Android manifest", () => {
  it("keeps the app's data (the signed-in session among it) out of device backups", () => {
    const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? "";
    expect(application).toMatch(/android:allowBackup="false"/);
  });

  it("keeps the keys for warnings and the alarm's switch on one phone, also when a new one takes over the old one's data", () => {
    const read = (file: string) => readFileSync(path.resolve(import.meta.dirname, "../../android/app", file), "utf8");
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    const rules = read("src/main/res/xml/data_extraction_rules.xml");
    // The files' names as Android has them: the app's, and what each class adds.
    const app = /applicationId "([\w.]+)"/.exec(read("build.gradle"))?.[1];
    const files = ["PushState", "NightAlarm"].map((c) => /getSharedPreferences\(ctx\.getPackageName\(\) \+ "([\w.]+)"/.exec(read(`src/main/java/io/github/kingcreeper531/stormcentral/${c}.java`))?.[1]);
    expect(files).toEqual([".push", ".night"]);
    expect(read("build.gradle")).not.toContain("applicationIdSuffix");
    for (const part of ["cloud-backup", "device-transfer"]) {
      const lines = new RegExp(`<${part}>([\\s\\S]*?)</${part}>`).exec(rules)?.[1]?.trim().split(/\n\s*/);
      expect(lines, part).toEqual(files.map((end) => `<exclude domain="sharedpref" path="${app}${end}.xml" />`));
    }
  });

  it("lets the alarm for tornado warnings show over the lock screen and vibrate, and only the app start it", () => {
    for (const right of ["USE_FULL_SCREEN_INTENT", "VIBRATE"]) expect(manifest).toContain(`<uses-permission android:name="android.permission.${right}" />`);
    for (const part of ["NightAlarmActivity", "NightAlarmReceiver"]) expect(new RegExp(`<\\w+\\b(?=[^>]*"\\.${part}")[^>]*>`).exec(manifest)?.[0], part).toContain('android:exported="false"');
    // It asks for no more than that: no alarm-clock right, no service that plays.
    expect(manifest).not.toMatch(/EXACT_ALARM|FOREGROUND_SERVICE|ACCESS_NOTIFICATION_POLICY|WAKE_LOCK/);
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
