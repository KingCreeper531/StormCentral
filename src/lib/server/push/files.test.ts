import { existsSync, mkdtempSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { JsonFile } from "./files";
import { removeFile } from "./registrations";

let folder: string;
beforeEach(() => void (folder = mkdtempSync(path.join(tmpdir(), "sc-files-"))));
afterEach(async () => {
  vi.restoreAllMocks();
  await rm(folder, { recursive: true, force: true });
});

it("is whole after two that wrote at the same time", async () => {
  const texts = [1, 2].map((n) => String(n).repeat(n * 40_000));
  const files = texts.map((text) => new JsonFile(folder, "told.json", () => text));
  for (let i = 0; i < 60; i++) {
    await Promise.all(files.map((f) => f.write()));
    expect(texts).toContain(JSON.parse(readFileSync(path.join(folder, "told.json"), "utf8")));
  }
  expect(readdirSync(folder)).toEqual(["told.json"]);
});

it("takes away what a stopped server left, but not what another one is just writing", async () => {
  const [old, young] = ["told.json.a.new", "told.json.b.new"].map((f) => path.join(folder, f)) as [string, string];
  for (const f of [old, young]) writeFileSync(f, "{");
  utimesSync(old, new Date(), new Date(Date.now() - 3_600_000));
  await new JsonFile(folder, "told.json", () => 1).write();
  expect([existsSync(old), existsSync(young)]).toEqual([false, true]);
});

it("leaves nothing of the phones when their list is deleted", async () => {
  for (const f of ["registrations.json", "registrations.json.a.new", "told.json"]) writeFileSync(path.join(folder, f), "[]");
  await removeFile(folder);
  expect(readdirSync(folder)).toEqual(["told.json"]);
});

it("says so when it's there and can't be read, and not when there is none", async () => {
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  const file = new JsonFile(folder, "told.json", () => 1);
  expect([await file.read(), said.mock.calls.length]).toEqual([null, 0]);
  writeFileSync(path.join(folder, "told.json"), '{"a":1}}');
  expect([await file.read(), said.mock.calls.length]).toEqual([null, 1]);
});
