import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { problems } from "./check-android-manifests";

const source = (set: string) => readFileSync(path.resolve(import.meta.dirname, `../android/app/src/${set}/AndroidManifest.xml`), "utf8");
const merged = (...permissions: string[]) => permissions.map((p) => `<uses-permission android:name="android.permission.${p}" />`).join("\n");

describe("the two Android versions", () => {
  it("keeps what installs apps in the GitHub version alone", () => {
    // Together these are what the GitHub version's manifest is made of.
    expect(problems("github", source("main").replace(/<uses-permission[^>]*tools:node="remove"[^>]*>/g, "") + source("github"))).toEqual([]);
    expect(source("main")).not.toMatch(/REQUEST_INSTALL_PACKAGES|UPDATE_PACKAGES|IGNORE_BATTERY|InstallStatusReceiver/);
    for (const p of ["REQUEST_INSTALL_PACKAGES", "UPDATE_PACKAGES_WITHOUT_USER_ACTION", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS", "SCHEDULE_EXACT_ALARM"]) {
      expect(source("play")).toContain(`"android.permission.${p}" tools:node="remove"`);
    }
  });

  it("says what a built manifest shouldn't have", () => {
    expect(problems("play", merged("INTERNET", "POST_NOTIFICATIONS"))).toEqual([]);
    expect(problems("play", merged("REQUEST_INSTALL_PACKAGES") + '<receiver android:name="x.InstallStatusReceiver"/>')).toEqual(["play: asks for REQUEST_INSTALL_PACKAGES", "play: has the updater"]);
    expect(problems("github", merged("INTERNET"))).toHaveLength(4);
  });
});
