// @ts-check
/**
 * Windows: a new version is put in place after the app has closed, which takes half a minute. Somebody who opens the app in
 * that time would have it ended by the installer, and see nothing. So it leaves word for the installer
 * (resources/installer.nsh), which opens it when it's done.
 */
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/** No installer takes longer. */
const LONGEST_MS = 2 * 60_000;
/** Opened once more after this long, nobody is left waiting: perhaps the installer failed. */
const TWICE_MS = 20_000;
const CLOSED = "updating.json";
/** The installer knows this name. */
const AGAIN = "open-after-update";

/** The app closes, and `version` is installed then. @param {string} dir @param {string} version */
export function closesForUpdate(dir, version) {
  try {
    rmSync(path.join(dir, AGAIN), { force: true });
    writeFileSync(path.join(dir, CLOSED), JSON.stringify({ version, at: Date.now() }));
  } catch {
    /* Then it's as if there were no such word. */
  }
}

/** The app opens. True: it's to close again, and the installer opens it. @param {string} dir @param {string} own its version @param {string[]} args what it was started with: the installer says --updated */
export function startsLater(dir, own, args) {
  const closed = path.join(dir, CLOSED), again = path.join(dir, AGAIN);
  try {
    if (!existsSync(closed)) return false;
    const { version, at } = JSON.parse(readFileSync(closed, "utf8"));
    const since = Date.now() - at;
    const asked = existsSync(again) ? Date.now() - statSync(again).mtimeMs : 0;
    if (!args.includes("--updated") && version !== own && since >= 0 && since < LONGEST_MS && asked < TWICE_MS) {
      if (!existsSync(again)) writeFileSync(again, "");
      return true;
    }
    rmSync(closed, { force: true });
    rmSync(again, { force: true });
  } catch {
    /* Unreadable: it opens. */
  }
  return false;
}
