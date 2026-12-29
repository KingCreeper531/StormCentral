// @ts-check
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { closesForUpdate, startsLater } from "./updating.mjs";

/** @type {string} */
let dir;
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "updating-"))));
afterEach(() => rmSync(dir, { recursive: true }));
const again = () => path.join(dir, "open-after-update");

it("opened while a new version is put in place, it leaves that to the installer", () => {
  expect(startsLater(dir, "0.11.1", [])).toBe(false);
  closesForUpdate(dir, "0.11.2");
  expect(startsLater(dir, "0.11.1", [])).toBe(true);
  expect(existsSync(again())).toBe(true);
  // The installer knows the file by this name.
  expect(readFileSync("desktop/resources/installer.nsh", "utf8")).toContain(`$APPDATA\\StormCentral\\${path.basename(again())}`);
  // The new one.
  expect(startsLater(dir, "0.11.2", [])).toBe(false);
  expect(existsSync(again())).toBe(false);
  expect(startsLater(dir, "0.11.1", [])).toBe(false);
});

it("doesn't close again when the installer has just opened it, whatever version it put in place", () => {
  closesForUpdate(dir, "0.11.3");
  expect(startsLater(dir, "0.11.1", [])).toBe(true);
  expect(startsLater(dir, "0.11.2", ["StormCentral.exe", "--updated"])).toBe(false);
  // And that settles it.
  expect(existsSync(again())).toBe(false);
  expect(startsLater(dir, "0.11.2", [])).toBe(false);
});

it("never keeps anybody out: not for long, not twice, not by a broken file", () => {
  closesForUpdate(dir, "0.11.2");
  writeFileSync(path.join(dir, "updating.json"), JSON.stringify({ version: "0.11.2", at: Date.now() - 121_000 }));
  expect(startsLater(dir, "0.11.1", [])).toBe(false);
  closesForUpdate(dir, "0.11.2");
  expect(startsLater(dir, "0.11.1", [])).toBe(true);
  utimesSync(again(), new Date(Date.now() - 21_000), new Date(Date.now() - 21_000));
  expect(startsLater(dir, "0.11.1", [])).toBe(false);
  writeFileSync(path.join(dir, "updating.json"), "{");
  expect(startsLater(dir, "0.11.1", [])).toBe(false);
});
