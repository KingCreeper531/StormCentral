#!/usr/bin/env node
/**
 * Checks the built Android manifests: the Google Play version may not install apps or ask for what Play restricts,
 * and the GitHub version still has what its updates need.
 *
 *   node scripts/check-android-manifests.ts android/app/build/intermediates/merged_manifests
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const UPDATES = ["REQUEST_INSTALL_PACKAGES", "UPDATE_PACKAGES_WITHOUT_USER_ACTION", "REQUEST_IGNORE_BATTERY_OPTIMIZATIONS"];
const NEVER = ["ACCESS_BACKGROUND_LOCATION"];
const NOT_ON_PLAY = [...UPDATES, "SCHEDULE_EXACT_ALARM", "USE_EXACT_ALARM", "USE_FULL_SCREEN_INTENT", "QUERY_ALL_PACKAGES", ...NEVER];

/** What's wrong with one version's merged manifest, in words. */
export function problems(flavor: "github" | "play", xml: string): string[] {
  const asked = new Set([...xml.matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*?android:name="android\.permission\.(\w+)"/g)].map((m) => m[1]));
  const updater = xml.includes("InstallStatusReceiver");
  if (flavor === "play") return [...NOT_ON_PLAY.filter((p) => asked.has(p)).map((p) => `play: asks for ${p}`), ...(updater ? ["play: has the updater"] : [])];
  return [...UPDATES.filter((p) => !asked.has(p)).map((p) => `github: ${p} is missing`), ...NEVER.filter((p) => asked.has(p)).map((p) => `github: asks for ${p}`), ...(updater ? [] : ["github: the updater is missing"])];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? "";
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => path.basename(f) === "AndroidManifest.xml");
  const found: string[] = [];
  for (const flavor of ["github", "play"] as const) {
    const file = files.find((f) => f.startsWith(`${flavor}Release`));
    if (!file) found.push(`${flavor}: no merged manifest in ${dir}`);
    else found.push(...problems(flavor, readFileSync(path.join(dir, file), "utf8")));
  }
  for (const p of found) console.log(`::error::${p}`);
  if (found.length) process.exit(1);
  console.log("✓ both Android manifests ask for what they should");
}
