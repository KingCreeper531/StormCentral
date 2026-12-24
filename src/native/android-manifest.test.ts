import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const file = (name: string) => readFileSync(path.resolve(import.meta.dirname, "../../android/app", name), "utf8");
const manifest = file("src/main/AndroidManifest.xml");

describe("Android manifest", () => {
  it("keeps the app's data (the signed-in session among it) out of device backups", () => {
    const application = /<application\b[^>]*>/.exec(manifest)?.[0] ?? "";
    expect(application).toMatch(/android:allowBackup="false"/);
  });

  it("keeps the keys for warnings and the alarm's switch on one phone, also when a new one takes over the old one's data", () => {
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
    const rules = file("src/main/res/xml/data_extraction_rules.xml");
    // The files' names as Android has them: the app's, and what each class adds.
    const app = /applicationId "([\w.]+)"/.exec(file("build.gradle"))?.[1];
    const files = ["PushState", "NightAlarm"].map((c) => /getSharedPreferences\(ctx\.getPackageName\(\) \+ "([\w.]+)"/.exec(file(`src/main/java/io/github/kingcreeper531/stormcentral/${c}.java`))?.[1]);
    expect(files).toEqual([".push", ".night"]);
    expect(file("build.gradle")).not.toContain("applicationIdSuffix");
    for (const part of ["cloud-backup", "device-transfer"]) {
      const lines = new RegExp(`<${part}>([\\s\\S]*?)</${part}>`).exec(rules)?.[1]?.trim().split(/\n\s*/);
      expect(lines, part).toEqual(files.map((end) => `<exclude domain="sharedpref" path="${app}${end}.xml" />`));
    }
  });

  it("has the alarm for tornado warnings, and the rights only it needs, in trial builds alone", () => {
    const trial = file("src/trial/AndroidManifest.xml");
    const rights = [...trial.matchAll(/<uses-permission android:name="android\.permission\.(\w+)"/g)].map((m) => m[1]);
    expect(rights).toEqual(["USE_FULL_SCREEN_INTENT", "VIBRATE", "USE_EXACT_ALARM"]);
    // Only the app starts it.
    for (const part of ["NightAlarmActivity", "NightAlarmReceiver"]) expect(new RegExp(`<\\w+\\b(?=[^>]*"\\.${part}")[^>]*>`).exec(trial)?.[0], part).toContain('android:exported="false"');
    expect(manifest).not.toMatch(/NightAlarm|FULL_SCREEN_INTENT|VIBRATE|EXACT_ALARM/);
    expect(manifest + trial).not.toMatch(/FOREGROUND_SERVICE|ACCESS_NOTIFICATION_POLICY|WAKE_LOCK/);
    expect(file("build.gradle")).toMatch(/if \(fastWarnings\) \{\s+debug\.manifest\.srcFile 'src\/trial\/AndroidManifest\.xml'\s+release\.manifest\.srcFile 'src\/trial\/AndroidManifest\.xml'\s+\}/);
    // Without them it's not offered, nor does it ring.
    expect(file("src/main/java/io/github/kingcreeper531/stormcentral/NightAlarm.java")).toMatch(/static boolean possible\(\) \{\s+return BuildConfig\.FAST_WARNINGS && /);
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
