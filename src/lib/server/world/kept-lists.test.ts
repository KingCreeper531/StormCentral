import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sourceOf } from "../../world/sources";
import { answered } from "./answered";
import { gather, newMemory } from "./gather";
import { FORMAT, keptLists, NAME } from "./kept-lists";

const NOW = Date.parse("2026-12-28T20:30:00Z");
const HOUR = 3_600_000;
const fixture = readFileSync(path.join(import.meta.dirname, "../../world/fixtures/no-blowing-snow.xml"));
const list = Buffer.from(`<rss version="2.0"><channel><item><link>https://api.met.no/a</link></item></channel></rss>`);
/** Norway's list with one real warning, as the helper hands it on. */
const norway = async (now = NOW) => {
  const got = answered("no", await gather(sourceOf("no")!, newMemory(), now, async (url) => ({ body: url.endsWith("/a") ? fixture : list, tag: null })));
  delete got.came;
  return got;
};

let dir = "";
const file = () => path.join(dir, NAME);
const written = async (l: Awaited<ReturnType<typeof norway>>, now = NOW) => {
  const k = keptLists(dir, 5);
  k.got(l, now);
  await vi.waitFor(() => expect(readdirSync(dir)).toEqual([NAME]));
  return k;
};
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "lists-"))));
afterEach(() => vi.restoreAllMocks());

it("gives a list back as it was, to the last corner, from a file only the app's user can read", async () => {
  const l = await norway();
  expect(l.warnings).toHaveLength(1);
  await written(l);
  expect(keptLists(dir).of("no", NOW + HOUR)).toEqual(l);
  expect(keptLists(dir).of("fi", NOW)).toBeNull();
  expect(statSync(file()).mode & 0o777).toBe(0o600);
});

it("is of no use after a day, or from the future, by its own time and the issuer's", async () => {
  const l = await norway();
  await written(l);
  const at = (now: number) => keptLists(dir).of("no", now) !== null;
  expect([at(NOW + 24 * HOUR), at(NOW + 24 * HOUR + 1), at(NOW - 30_000), at(NOW - 2 * 60_000)]).toEqual([true, false, true, false]);
  // The issuer's own time counts, and the one in the list itself, whatever stands beside it.
  const old = (hours: number) => ({ ...l, read: { ...l.read, madeAt: NOW - hours * HOUR } });
  await written(old(23));
  await vi.waitFor(() => expect(keptLists(dir).of("no", NOW)).toEqual(old(23)));
  expect(at(NOW + 2 * HOUR)).toBe(false);
  const saved = JSON.parse(readFileSync(file(), "utf8")) as { lists: Record<string, { at: number }> };
  saved.lists.no!.at = NOW + 2 * HOUR;
  writeFileSync(file(), JSON.stringify(saved));
  expect(at(NOW + 2 * HOUR)).toBe(false);
});

it("a file that is cut off, changed, empty, another version's or something else gives nothing, and the next writing puts it right", async () => {
  const l = await norway();
  await written(l);
  const whole = readFileSync(file());
  const nothing = (what: string) => expect(keptLists(dir).of("no", NOW), what).toBeNull();
  for (let n = 0; n < whole.length; n += 97) {
    writeFileSync(file(), whole.subarray(0, n));
    nothing(`${n} bytes`);
  }
  const from = whole.indexOf('"list":"') + 8;
  for (let i = from; i < whole.length - 6; i += 101) {
    const changed = Buffer.from(whole);
    changed[i] = changed[i] === 65 ? 66 : 65;
    writeFileSync(file(), changed);
    // A bit that doesn't count (the packer's name for the computer) may change; then the list is still the same one.
    const got = keptLists(dir).of("no", NOW);
    if (got) expect(got, `byte ${i}`).toEqual(l);
  }
  const saved = JSON.parse(whole.toString()) as { format: number; lists: Record<string, { at: number; list: string }> };
  const packed = (o: unknown) => ({ format: FORMAT, lists: { no: { at: NOW, list: gzipSync(JSON.stringify(o)).toString("base64") } } });
  const others: unknown[] = [null, [], 7, { ...saved, format: FORMAT + 1 }, { lists: saved.lists }, { format: FORMAT }, { format: FORMAT, lists: { no: null } }, { format: FORMAT, lists: { no: { at: "x", list: 1 } } }, packed(null), packed({}), packed({ source: "no", read: { readAt: NOW, madeAt: null }, warnings: [{ id: "de:1", source: "de" }] }), packed({ source: "fi", read: l.read, warnings: [] }), { format: FORMAT, lists: { no: { at: NOW, list: gzipSync(Buffer.alloc(50_000_000, " ")).toString("base64") } } }];
  for (const o of others) {
    writeFileSync(file(), JSON.stringify(o));
    nothing(JSON.stringify(o).slice(0, 80));
  }
  writeFileSync(file(), Buffer.alloc(20_000_001, " "));
  nothing("too big");
  const again = keptLists(dir, 5);
  again.got(l, NOW);
  await vi.waitFor(() => expect(keptLists(dir).of("no", NOW)).toEqual(l));
});

it("a damaged list takes no other along, and a new reader keeps those that it hasn't asked for yet", async () => {
  const l = await norway();
  await written(l);
  const fi = { ...l, source: "fi", warnings: [], words: {}, exact: {}, boxes: {} };
  const second = keptLists(dir, 5);
  second.got(fi, NOW);
  await vi.waitFor(() => expect(keptLists(dir).of("fi", NOW)).toEqual(fi));
  expect(keptLists(dir).of("no", NOW)).toEqual(l);
  const saved = JSON.parse(readFileSync(file(), "utf8")) as { lists: Record<string, { list: string }> };
  saved.lists.no!.list = saved.lists.no!.list.slice(0, 200);
  writeFileSync(file(), JSON.stringify(saved));
  expect(keptLists(dir).of("no", NOW)).toBeNull();
  expect(keptLists(dir).of("fi", NOW)).toEqual(fi);
});

it("writes at once what it says that's new, mere new times once in its interval, says when it can't, and clears up after one that was stopped while writing", async () => {
  const l = await norway();
  const [left, busy] = [`${NAME}.a.new`, `${NAME}.b.new`];
  for (const f of [left, busy]) writeFileSync(path.join(dir, f), "half");
  utimesSync(path.join(dir, left), new Date(Date.now() - 700_000), new Date(Date.now() - 700_000));
  const k = keptLists(dir, 60);
  expect(readdirSync(dir)).toEqual([busy]);
  const readAt = () => keptLists(dir).of("no", NOW)?.read.readAt;
  k.got(l, NOW);
  await vi.waitFor(() => expect(readAt()).toBe(NOW));
  k.got({ ...l, read: { ...l.read, readAt: NOW + 1 } }, NOW);
  await new Promise((r) => setTimeout(r, 20));
  expect(readAt()).toBe(NOW);
  await vi.waitFor(() => expect(readAt()).toBe(NOW + 1));
  // Several at once, and the last word is the one that stays.
  for (let i = 2; i < 12; i++) k.got({ ...l, read: { ...l.read, readAt: NOW + i }, warnings: l.warnings.map((w) => ({ ...w, ...(i % 2 && { maybeWithdrawn: true as const }) })) }, NOW);
  await vi.waitFor(() => expect(readAt()).toBe(NOW + 11));
  await new Promise((r) => setTimeout(r, 20));
  expect(keptLists(dir).of("no", NOW)?.warnings[0]?.maybeWithdrawn).toBe(true);
  // Another level or shape under the same identifier is news as well.
  k.got({ ...l, read: { ...l.read, readAt: NOW + 11.5 } }, NOW);
  await vi.waitFor(() => expect(readAt()).toBe(NOW + 11.5));
  for (const [i, news] of [{ warnings: l.warnings.map((w) => ({ ...w, severity: "Extreme" as const })) }, { pack: new Uint8Array([...l.pack, 0]) }].entries()) {
    k.got({ ...l, ...news, read: { ...l.read, readAt: NOW + 12 + i } }, NOW);
    await vi.waitFor(() => expect(readAt()).toBe(NOW + 12 + i), { timeout: 40, interval: 5 });
  }
  // The process ends: at once, without waiting for anything.
  k.got({ ...l, read: { ...l.read, readAt: NOW + 20 } }, NOW);
  k.end();
  expect(readAt()).toBe(NOW + 20);
  // Whatever was still being written doesn't take its place.
  await vi.waitFor(() => expect(readdirSync(dir).sort()).toEqual([NAME, busy].sort()));
  expect(readAt()).toBe(NOW + 20);
  expect(k.trouble()).toBeUndefined();

  dir = mkdtempSync(path.join(tmpdir(), "lists-"));
  mkdirSync(file()); // a folder in its place
  const cant = keptLists(dir, 5);
  expect(cant.of("no", NOW)).toBeNull();
  cant.got(l, NOW);
  await vi.waitFor(() => expect(cant.trouble()).toMatch(/^E[A-Z]+$/));
  expect(readdirSync(dir)).toEqual([NAME]);
});

/** A list is kept as the version that wrote it made it. Has it other fields now? Then FORMAT has to go up, and this with it. Not for `stayed` and `trail`: an older version passes over them, and a newer one goes without. */
it("holds lists with the fields of format 1", async () => {
  expect(FORMAT).toBe(1);
  const l = await norway();
  expect(Object.keys(l).sort()).toEqual(["box", "boxes", "exact", "pack", "read", "source", "trail", "warnings", "words"]);
  expect(Object.keys(l.trail!).sort()).toEqual(["from", "known", "named", "taken"]);
  expect(Object.keys(l.read).sort()).toEqual(["madeAt", "newestAt", "readAt", "undrawn", "unread"]);
  expect(Object.keys(l.warnings[0]!).sort()).toEqual(["area", "asks", "begins", "certainty", "danger", "ends", "id", "level", "names", "sent", "severity", "source", "urgency", "url", "where"]);
  expect(Object.keys(l.words[l.warnings[0]!.id]![0]!).sort()).toEqual(["description", "event", "headline", "instruction", "lang"]);
});
