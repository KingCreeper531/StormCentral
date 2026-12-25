import { appendFileSync, existsSync, mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";
import type { CanadaList, EcccFeature } from "../feeds/canada-list";

vi.mock("server-only", () => ({}));
let tell: ((list: CanadaList) => void) | undefined;
vi.mock("../feeds/canada-list", () => ({ onCanadaList: (t: typeof tell) => (tell = t) }));
const { addLines, readBack, recordStorms, stormRecorder, STORMS_FILE } = await import("./canada-storms-file");

const NOW = Date.parse("2026-12-24T09:48:00Z");
const alert = (id: string, name: string, more: Partial<EcccFeature["properties"]> = {}): EcccFeature => ({ id, geometry: null, properties: { alert_type: "warning", alert_name_en: name, status_en: "issued", ...more } });
const list = (features: EcccFeature[], partial = false): CanadaList => ({ features, asOf: "2026-12-24T09:47:30.000Z", partial, unread: 0 });
const folder = () => mkdtempSync(path.join(tmpdir(), "storms-"));
const read = (dir: string) => readFileSync(path.join(dir, STORMS_FILE), "utf8").trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>);

it("writes each storm warning once, again when anything of it changes, and when it's gone", () => {
  const news = stormRecorder();
  const storm = alert("a", "severe thunderstorm warning");
  const others = [alert("w", "wind warning"), alert("s", "severe thunderstorm watch", { alert_type: "watch" })];
  expect(news(list([storm, ...others]), NOW)).toEqual([{ list: "2026-12-24T09:47:30.000Z", at: "2026-12-24T09:48:00.000Z", first: true, alert: storm }]);
  expect(news(list([storm, ...others]), NOW)).toEqual([]);
  const updated = alert("a", "severe thunderstorm warning", { status_en: "updated" });
  const tornado = alert("t", "tornado warning");
  const lines = news(list([updated, tornado]), NOW);
  expect(lines).toMatchObject([{ alert: updated }, { alert: tornado }]);
  expect(lines[1]).not.toHaveProperty("first");
  // A list that may lack some says nothing of what isn't in it.
  expect(news(list([], true), NOW)).toEqual([]);
  expect(news(list([tornado]), NOW)).toMatchObject([{ gone: "a" }]);
  expect(news(list([tornado]), NOW)).toEqual([]);
});

it("keeps red ones of any kind, from when they turn red until they no longer are", () => {
  const news = stormRecorder();
  const rain = (risk_colour_en: string) => alert("r", "rainfall warning", { risk_colour_en });
  expect(news(list([rain("orange")]), NOW)).toEqual([]);
  expect(news(list([rain("red")]), NOW)).toMatchObject([{ alert: { id: "r" } }]);
  expect(news(list([rain("red")]), NOW)).toEqual([]);
  expect(news(list([rain("orange")]), NOW)).toMatchObject([{ gone: "r" }]);
});

it("only adds to the file, for nobody else to read, until it's full", async () => {
  const dir = folder();
  const line = { list: "x", at: "y", gone: "a" };
  expect(await addLines(dir, [line, line])).toBe(true);
  expect(await addLines(dir, [{ ...line, gone: "b" }])).toBe(true);
  expect(read(dir).map((l) => l.gone)).toEqual(["a", "a", "b"]);
  expect(statSync(path.join(dir, STORMS_FILE)).mode & 0o777).toBe(0o600);
  const size = statSync(path.join(dir, STORMS_FILE)).size;
  expect(await addLines(dir, [line], { max: size + 10 })).toBe(false);
  expect(statSync(path.join(dir, STORMS_FILE)).size).toBe(size);
});

it("goes on after a restart where it was, also after one in the middle of a write", async () => {
  const dir = folder();
  recordStorms(dir);
  const [a, b] = [alert("a", "tornado warning"), alert("b", "severe thunderstorm warning")];
  tell!(list([a, b]));
  await vi.waitFor(() => expect(read(dir)).toHaveLength(2));
  appendFileSync(path.join(dir, STORMS_FILE), '{"list":"x","at":"2026-12-24T09:4');
  recordStorms(dir);
  const c = alert("c", "tornado warning");
  tell!(list([a, c]));
  const lines = () => readFileSync(path.join(dir, STORMS_FILE), "utf8").trim().split("\n");
  await vi.waitFor(() => expect(lines()).toHaveLength(5));
  // Not "a" again, which hasn't changed. "b" left the list in between.
  expect(lines()[2]).toBe('{"list":"x","at":"2026-12-24T09:4');
  expect(lines().slice(3).map((l) => JSON.parse(l) as object)).toMatchObject([{ first: true, alert: c }, { gone: "b" }]);
  expect([...readBack(dir).known.keys()]).toEqual(["a", "c"]);
  // Nor what is from days ago: it has ended long since.
  expect(readBack(dir, Date.now() + 25 * 3_600_000).known.size).toBe(0);
});

it("hears of the lists the map loads, and says once when it can't write", async () => {
  const dir = folder();
  recordStorms(dir);
  tell!(list([alert("a", "tornado warning")]));
  tell!(list([]));
  await vi.waitFor(() => expect(read(dir)).toHaveLength(2));
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  recordStorms(path.join(dir, "not-there"));
  for (const id of ["b", "c", "d"]) tell!(list([alert(id, "tornado warning")]));
  await vi.waitFor(() => expect(error).toHaveBeenCalled());
  tell!(list([alert("e", "tornado warning")]));
  await new Promise((r) => setTimeout(r, 50));
  expect(error).toHaveBeenCalledTimes(1);
  expect(existsSync(path.join(dir, "not-there"))).toBe(false);
  // Neither on Vercel nor on a computer at home.
  tell = undefined;
  recordStorms(null);
  expect(tell).toBeUndefined();
  error.mockRestore();
});
