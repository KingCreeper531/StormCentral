import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32, deflateRawSync, gunzipSync, gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { speaksOf } from "../../world/cap";
import { placeIn } from "../../world/shape";
import { sourceOf } from "../../world/sources";
import { tellsOf } from "../../world/tells";
import type { WorldWarning } from "../../world/types";
import { answered, type Answered } from "./answered";
import type { Ask } from "./gather";
import { NAME } from "./kept-lists";
import { reader } from "./reader";
import { staying, takenBy } from "./stay";

const HOUR = 3_600_000;
const MIN = 60_000;
/** Before the evening's restart, on Dec 29, 2026. */
const NOW = Date.parse("2026-12-29T23:30:00Z");
const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`), "utf8");
const [EAST_ID, OLDER_ID] = ["is-IMO-08459b12-518e-4337-a280-806f49206371", "is-IMO-2f185eee-75c2-4a4b-aaa4-2009569935a7"];
const west = fixture("is-snowstorm-allclear");
const WEST_ID = /<identifier>([^<]+)/.exec(west)![1]!;
const east = fixture("is-snowstorm-update-allclear");
/** What stands in the place of `east`: sent an hour later. */
const later = (type = "Update", names = EAST_ID) => east.replace(EAST_ID, "is-IMO-later").replace(OLDER_ID, names).replace("<msgType>Update", `<msgType>${type}`).replace("<sent>2026-12-29T21", "<sent>2026-12-29T22");
/** One whose end can't be right. */
const endless = east.replaceAll("<expires>2026-12-30", "<expires>2026-08-30");

const LIST = "https://api.vedur.is/cap/v1/capbroker/active/feed/met";
let files: Record<string, string | null> = {};
/** The service: its list names all of `files`; one that is null doesn't answer. */
const how: Ask = async (url) => {
  if (url === LIST) return { body: Buffer.from(`<rss><channel>${Object.keys(files).map((n) => `<item><link>https://api.vedur.is/${n}</link></item>`).join("")}</channel></rss>`), tag: null };
  const file = files[url.split("/").at(-1)!];
  if (!file) throw new Error("timeout");
  return { body: Buffer.from(file), tag: null };
};
const WRITE_MS = 5;
let dir = "";
beforeEach(() => void (dir = mkdtempSync(path.join(tmpdir(), "stay-"))));
const start = () => {
  const answer = reader(how, WRITE_MS);
  return async (now = NOW) => told(await answer({ source: "is", now, dir }), now);
};
function told(got: Answered, now: number) {
  if ("failed" in got) throw new Error(got.failed);
  return { got, ids: got.warnings.map((w) => w.id.slice(3)).sort(), tells: tellsOf(got.read, sourceOf("is")!, now).is };
}
/** Until what was answered last is in the file. */
const kept = async (ids: string[], now = NOW) => vi.waitFor(async () => {
  expect(readdirSync(dir)).toEqual([NAME]);
  expect(told(await reader(how)({ source: "is", now, dir, kept: true }), now).ids).toEqual(ids);
});
const doubtful = (got: { warnings: WorldWarning[] }) => got.warnings.filter((w) => w.maybeWithdrawn).map((w) => w.id.slice(3)).sort();
const BOTH = [EAST_ID, WEST_ID].sort();

describe("a restart, and a service that answers only in part", () => {
  it("keeps what we had: with its shape, its words and its times, and the country isn't called whole", async () => {
    files = { west, east };
    const first = await start()();
    expect([first.ids, first.tells]).toEqual([BOTH, "whole"]);
    await kept(BOTH);
    files = { west, east: null };
    const { got, ids, tells } = await start()();
    expect([ids, tells]).toEqual([BOTH, "partial"]);
    for (const key of ["exact", "boxes", "words", "box"] as const) expect(got[key]).toEqual(first.got[key]);
    expect(got.warnings).toEqual(first.got.warnings);
    expect(Buffer.from(got.pack)).toEqual(Buffer.from(first.got.pack));
    const [lon, lat] = [(got.boxes[`is:${EAST_ID}`]![0] + got.boxes[`is:${EAST_ID}`]![2]) / 2, (got.boxes[`is:${EAST_ID}`]![1] + got.boxes[`is:${EAST_ID}`]![3]) / 2];
    expect(placeIn(got.exact[`is:${EAST_ID}`]!, { lat, lon }, 30)).not.toBeNull();
  });

  it("two in a row, with nothing but the list answering: both times all is there, and on the disk too", async () => {
    files = { west, east };
    await start()();
    await kept(BOTH);
    files = { west: null, east: null };
    for (const at of [NOW, NOW + HOUR]) {
      const { ids, tells } = await start()(at);
      expect([ids, tells]).toEqual([BOTH, "partial"]);
      await new Promise((r) => setTimeout(r, WRITE_MS * 10));
      await kept(BOTH, at);
    }
    // And the service comes back.
    files = { west, east };
    expect(await start()(NOW + HOUR)).toMatchObject({ ids: BOTH, tells: "whole" });
  });

  it("when even the list doesn't answer, what is on the disk stays as it is", async () => {
    files = { west, east };
    await start()();
    await kept(BOTH);
    const before = readFileSync(path.join(dir, NAME), "utf8");
    for (let i = 0; i < 2; i++) expect(await reader(async () => Promise.reject(new Error("timeout")), WRITE_MS)({ source: "is", now: NOW, dir })).toEqual({ source: "is", failed: "timeout" });
    await new Promise((r) => setTimeout(r, WRITE_MS * 10));
    expect(readFileSync(path.join(dir, NAME), "utf8")).toBe(before);
    files = { west: null, east: null };
    expect((await start()()).ids).toEqual(BOTH);
  });

  it("stopped in the middle of writing: the last whole file counts", async () => {
    files = { west, east };
    await start()();
    await kept(BOTH);
    // Half of the next one lies beside it, and never got its place.
    writeFileSync(path.join(dir, `${NAME}.half.new`), readFileSync(path.join(dir, NAME)).subarray(0, 300));
    files = { west: null, east: null };
    expect((await start()()).ids).toEqual(BOTH);
  });

  it("without anything kept it shows what it could read, and says that there's more", async () => {
    files = { west, east: null };
    expect(await start()()).toMatchObject({ ids: [WEST_ID], tells: "partial" });
  });
});

describe("without a restart", () => {
  it("one whose update can't be had yet stays, in doubt, and goes when it's read", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west, later: null };
    const { got, ids, tells } = await look(NOW + MIN);
    expect([ids, tells]).toEqual([BOTH, "partial"]);
    expect(doubtful(got)).toEqual([EAST_ID]);
    files = { west, later: later() };
    expect(await look()).toMatchObject({ ids: ["is-IMO-later", WEST_ID].sort(), tells: "whole" });
  });

  it("never stands beside its own update, nor after its cancellation, though something else is missing", async () => {
    for (const [type, left] of [["Update", ["is-IMO-later", WEST_ID].sort()], ["Cancel", [WEST_ID]]] as const) {
      files = { west, east };
      const look = start();
      await look();
      files = { west, later: later(type), other: null };
      expect(await look(), type).toMatchObject({ ids: left, tells: "partial" });
    }
  });

  it("goes with a list that was read whole and doesn't have it", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west };
    expect(await look()).toMatchObject({ ids: [WEST_ID], tells: "whole" });
  });

  it("goes at its end, list or no list", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west, other: null };
    const end = Date.parse("2026-12-30T22:00:00Z");
    expect((await look(end - 1)).ids).toContain(EAST_ID);
    expect((await look(end)).ids).not.toContain(EAST_ID);
  });

  it("without a clear end: for 48 hours after the last list that had it, restarts or not", async () => {
    files = { west, endless };
    await start()();
    await kept(BOTH);
    files = { west, other: null };
    for (const [hours, there] of [[20, true], [40, true], [48, true], [48.1, false]] as const) {
      const { got, ids } = await start()(NOW + hours * HOUR);
      expect(ids.includes(EAST_ID), `${hours} h`).toBe(there);
      if (there) expect(got.stayed![`is:${EAST_ID}`]).toBe(NOW);
      await new Promise((r) => setTimeout(r, WRITE_MS * 10));
    }
  });

  it("withdrawn without a word, it goes though a file is missing that stood in the list beside it", async () => {
    files = { west, east, other: null };
    const look = start();
    expect(await look()).toMatchObject({ ids: BOTH, tells: "partial" });
    files = { west, other: null };
    expect((await look(NOW + MIN)).ids).toEqual([WEST_ID]);
    await kept([WEST_ID], NOW + MIN);
    // Also over a restart in between.
    files = { west, east, other: null };
    await start()(NOW + 2 * MIN);
    await kept(BOTH, NOW + 2 * MIN);
    files = { west, other: null };
    expect((await start()(NOW + 3 * MIN)).ids).toEqual([WEST_ID]);
    await kept([WEST_ID], NOW + 3 * MIN);
    // One that came into the list since could be its successor.
    files = { west, east, other: null };
    await start()(NOW + 4 * MIN);
    await kept(BOTH, NOW + 4 * MIN);
    files = { west, other: null, new: null };
    const { got, ids } = await start()(NOW + 5 * MIN);
    expect([ids, doubtful(got)]).toEqual([BOTH, [EAST_ID]]);
  });

  it("a red phase isn't put in doubt by the update of a yellow one in the same region", async () => {
    const red = east.replace(EAST_ID, "is-IMO-red").replaceAll("<value>Yellow", "<value>Red").replace("<msgType>Update", "<msgType>Alert").replace(/<references>[^<]*<\/references>/, "");
    files = { red, yellow: east };
    await start()();
    await kept([EAST_ID, "is-IMO-red"].sort());
    files = { red: null, later: later("Update", "is-IMO-between") };
    const { got, ids } = await start()(NOW + MIN);
    expect(ids).toEqual([EAST_ID, "is-IMO-later", "is-IMO-red"].filter((id) => id !== EAST_ID));
    expect(doubtful(got)).toEqual([]);
  });

  it("what we had stays for three hours after the first list that suddenly names none: in doubt, the country quiet, the kept list as it was", async () => {
    files = { west, east };
    const look = start();
    await look();
    await kept(BOTH);
    const list = () => (JSON.parse(readFileSync(path.join(dir, NAME), "utf8")) as { lists: { is: { list: string } } }).lists.is.list;
    const before = list();
    files = {};
    // The service was out for longer than three hours before.
    const first = NOW + 5 * HOUR;
    for (const [again, at] of [[look, first], [look, first + MIN], [start(), first + 2 * HOUR], [start(), first + 3 * HOUR]] as const) {
      const { got, ids, tells } = await again(at);
      expect([ids, tells, doubtful(got)]).toEqual([BOTH, "quiet", BOTH]);
      await new Promise((r) => setTimeout(r, WRITE_MS * 10));
      expect(list()).toBe(before);
    }
    // Restarts or not, they count from the first one.
    expect(await start()(first + 3 * HOUR + MIN)).toMatchObject({ ids: [], tells: "quiet" });
  });
  it("back again they're as sure as before, and the next empty list has three hours of its own; what's older than a day goes at once", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = {};
    expect(doubtful((await look(NOW + HOUR)).got)).toEqual(BOTH);
    files = { west, east };
    const back = await look(NOW + 2 * HOUR);
    expect([back.ids, back.tells, doubtful(back.got)]).toEqual([BOTH, "whole", []]);
    files = {};
    expect((await look(NOW + 4 * HOUR)).ids).toEqual(BOTH);
    expect((await look(NOW + 6.9 * HOUR)).ids).toEqual(BOTH);
    files = { west: west.replaceAll(/<expires>[^<]*/g, "<expires>2027-01-03T00:00:00-00:00") };
    const old = start();
    await old(NOW + 7 * HOUR);
    files = {};
    expect((await old(NOW + 31 * HOUR)).ids).toEqual([WEST_ID]);
    files = { west: west.replaceAll(/<expires>[^<]*/g, "<expires>2027-01-03T00:00:00-00:00") };
    const older = start();
    await older(NOW + 7 * HOUR);
    files = {};
    expect((await older(NOW + 31 * HOUR + MIN)).ids).toEqual([]);
  });

  it("a doubt goes when the list names it again, though its file doesn't come", async () => {
    files = { west, east };
    await start()();
    await kept(BOTH);
    const again = start();
    files = { west, new: null };
    expect(doubtful((await again(NOW + MIN)).got)).toEqual([EAST_ID]);
    files = { west, east: null, new: null };
    expect(await again(NOW + 2 * MIN)).toMatchObject({ ids: BOTH });
    expect(doubtful((await again(NOW + 3 * MIN)).got)).toEqual([]);
  });

  it("one that stood beside its successor for a round stays while that one's file doesn't come", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west, east, later: null };
    expect((await look(NOW + MIN)).ids).toEqual(BOTH);
    files = { west, later: null };
    for (const at of [2, 7, 12]) {
      const { got, ids } = await look(NOW + at * MIN);
      expect([ids, doubtful(got)]).toEqual([BOTH, [EAST_ID]]);
    }
    files = { west, later: later() };
    expect((await look(NOW + 17 * MIN)).ids).toEqual(["is-IMO-later", WEST_ID].sort());
  });

  it("from a list that an older version kept, without addresses: what only stays is in doubt", async () => {
    files = { west, east };
    await start()();
    await kept(BOTH);
    const file = path.join(dir, NAME);
    const saved = JSON.parse(readFileSync(file, "utf8")) as { lists: { is: { list: string } } };
    const list = JSON.parse(gunzipSync(Buffer.from(saved.lists.is.list, "base64")).toString()) as { trail?: unknown };
    delete list.trail;
    saved.lists.is.list = gzipSync(JSON.stringify(list)).toString("base64");
    writeFileSync(file, JSON.stringify(saved));
    files = { west, east: null };
    const { got, ids } = await start()(NOW + MIN);
    expect([ids, doubtful(got)]).toEqual([BOTH, [EAST_ID]]);
  });
});

it("empty right after more than a day without a list, or with nothing remembered at all: something may be missing until it has been empty for three hours", async () => {
  const no = sourceOf("no")!;
  let list = "";
  const how: Ask = async (url) => {
    if (!list) throw new Error("timeout");
    return { body: Buffer.from(url.endsWith("/a") ? fixture("no-blowing-snow") : list), tag: null };
  };
  const look = async (answer: ReturnType<typeof reader>, at: number) => {
    const got = await answer({ source: "no", now: at, dir });
    return "failed" in got ? "failed" : [got.warnings.length, tellsOf(got.read, no, at).is];
  };
  const T = Date.parse("2026-12-28T20:30:00Z");
  const EMPTY = "<rss><channel><title>x</title></channel></rss>";
  const one = reader(how, WRITE_MS);
  list = "<rss><channel><item><link>https://api.met.no/a</link></item></channel></rss>";
  expect(await look(one, T)).toEqual([1, "whole"]);
  list = "";
  expect(await look(one, T + 26 * HOUR)).toBe("failed");
  list = EMPTY;
  for (const answer of [one, reader(how, WRITE_MS)]) {
    for (const h of [27, 28, 30]) expect(await look(answer, T + h * HOUR), String(h)).toEqual([0, "partial"]);
    expect(await look(answer, T + 30 * HOUR + MIN)).toEqual([0, "whole"]);
    expect(await look(answer, T + 31 * HOUR)).toEqual([0, "whole"]);
    dir = mkdtempSync(path.join(tmpdir(), "stay-"));
  }
  // The three hours don't begin anew with every start: a calm country is called calm, however often the reader has slept meanwhile.
  for (const [h, says] of [[40, "partial"], [42, "partial"], [44, "whole"], [46, "whole"], [80, "whole"]] as const) {
    // (Only after a day without anybody they do.)
    if (h === 80) for (const more of [60, 78]) {
      expect(await look(reader(how, WRITE_MS), T + more * HOUR)).toEqual([0, "whole"]);
      await new Promise((r) => setTimeout(r, WRITE_MS * 20));
    }
    expect(await look(reader(how, WRITE_MS), T + h * HOUR), String(h)).toEqual([0, says]);
    await new Promise((r) => setTimeout(r, WRITE_MS * 20));
    // What stands in the file is no list, for this version and for older ones, which only know `at` and `list`.
    const l = JSON.parse(readFileSync(path.join(dir, NAME), "utf8")).lists.no as { at: number; list: string };
    if (says === "partial") expect([l.at, l.list]).toEqual([T + 40 * HOUR, ""]);
    expect("failed" in (await reader(how)({ source: "no", now: T + h * HOUR, dir, kept: true }))).toBe(says === "partial");
  }
});

it("in a list of what holds now one that's named without its cancellation holds, in doubt, though that one had ended meanwhile", async () => {
  files = { west, east };
  const look = start();
  await look();
  const cancel = later("Cancel").replaceAll("<expires>2026-12-30T22", "<expires>2026-12-30T00");
  for (const [a, b] of [["east", east], ["west", west]] as const) {
    files = { west, later: cancel, [a]: b };
    expect(await look(NOW + MIN)).toMatchObject({ ids: [WEST_ID], tells: "whole" });
  }
  // Out for an hour.
  files = { west, east };
  const { got, ids } = await look(NOW + HOUR);
  expect([ids, doubtful(got)]).toEqual([BOTH, [EAST_ID]]);
});

/** Norway's identifiers at sea are the bulletin's time, the area and the kind: a new one can have a cancelled one's. */
it("a warning sent again under the identifier of a cancelled one is a new one, over a restart too", async () => {
  const no = sourceOf("no")!;
  const at = Date.parse("2026-12-28T20:00:00Z");
  const real = fixture("no-severe-icing");
  const ID = /<identifier>([^<]+)/.exec(real)![1]!;
  const sent = (xml: string, minutes: number) => xml.replace(/<sent>[^<]*/, `<sent>${new Date(at + minutes * MIN).toISOString().replace(".000Z", "+00:00")}`).replaceAll(/<onset>[^<]*/g, "<onset>2026-12-28T20:00:00+00:00").replaceAll(/<expires>[^<]*/g, "<expires>2026-12-30T00:00:00+00:00");
  const cancel = fixture("no-cancel-green").replace(/<references>[^<]*/, `<references>x,${ID},2026-12-28T20:00:00+00:00`);
  const list: Ask = async (url) => {
    if (url === (no.feed as { urls: readonly string[] }).urls[0]) return { body: Buffer.from(`<rss><channel>${Object.keys(files).map((n) => `<item><link>https://api.met.no/${n}</link></item>`).join("")}</channel></rss>`), tag: null };
    const file = files[url.split("/").at(-1)!];
    if (!file) throw new Error("timeout");
    return { body: Buffer.from(file), tag: null };
  };
  const look = async (answer: ReturnType<typeof reader>, minutes: number) => {
    const got = await answer({ source: "no", now: at + minutes * MIN, dir });
    if ("failed" in got) throw new Error(got.failed);
    return [got.warnings.map((w) => w.sent), tellsOf(got.read, no, at + minutes * MIN).is];
  };
  const [old, taken, again] = [sent(real, 0), sent(cancel, 5), sent(real, 10)];
  const answer = reader(list, WRITE_MS);
  files = { old };
  expect((await look(answer, 1))[0]).toHaveLength(1);
  files = { old, taken };
  expect(await look(answer, 6)).toEqual([[], "whole"]);
  // Both under one identifier in the list, whichever comes first.
  for (const both of [{ old, taken, again }, { again, taken, old }]) {
    files = both;
    expect(await look(answer, 11)).toEqual([[new Date(at + 10 * MIN).toISOString()], "whole"]);
  }
  // After a restart only the old one of the two comes: the new one stays, and the old one doesn't come back.
  await new Promise((r) => setTimeout(r, WRITE_MS * 20));
  files = { old, taken: null, again: null };
  expect(await look(reader(list, WRITE_MS), 12)).toEqual([[new Date(at + 10 * MIN).toISOString()], "partial"]);
  // Nor in its place, where nobody ever saw the cancellation.
  dir = mkdtempSync(path.join(tmpdir(), "stay-"));
  files = { old, taken: null, again };
  expect((await look(reader(list, WRITE_MS), 12))[0]).toEqual([new Date(at + 10 * MIN).toISOString()]);
  await new Promise((r) => setTimeout(r, WRITE_MS * 20));
  files = { old, taken: null, again: null };
  expect(await look(reader(list, WRITE_MS), 13)).toEqual([[new Date(at + 10 * MIN).toISOString()], "partial"]);
  await new Promise((r) => setTimeout(r, WRITE_MS * 20));
  // Here an empty list could be believed: for three hours it isn't, where we had something, and nothing is called whole.
  files = {};
  const doubted = reader(list, WRITE_MS);
  for (const [minutes, says] of [[20, [[new Date(at + 10 * MIN).toISOString()], "partial"]], [199, [[new Date(at + 10 * MIN).toISOString()], "partial"]], [201, [[], "whole"]], [206, [[], "whole"]]] as const) expect(await look(doubted, minutes), String(minutes)).toEqual(says);
  // The last one we had runs out meanwhile: some may be missing all the same. But with all of them over an empty list is what it is.
  const short = { again: again.replaceAll(/<expires>[^<]*/g, "<expires>2026-12-28T21:30:00+00:00") };
  for (const [before, minutes, says] of [[60, 85, "partial"], [60, 95, "partial"], [89, 95, "whole"]] as const) {
    dir = mkdtempSync(path.join(tmpdir(), "stay-"));
    const one = reader(list, WRITE_MS);
    files = short;
    await look(one, before);
    files = {};
    if (says === "partial") await look(one, 65);
    expect((await look(one, minutes))[1], `${before} ${minutes}`).toBe(says);
  }
  // About to be over when the list was empty: it stays till its end, in doubt, and then the empty list is believed. Over a restart too.
  for (const restarts of [false, true]) {
    dir = mkdtempSync(path.join(tmpdir(), "stay-"));
    let one = reader(list, WRITE_MS);
    files = short;
    await look(one, 78);
    files = {};
    for (const [minutes, says] of [[80, "partial"], [81, "partial"], [89, "partial"], [91, "whole"], [96, "whole"]] as const) {
      if (restarts) {
        await new Promise((r) => setTimeout(r, WRITE_MS * 20));
        one = reader(list, WRITE_MS);
      }
      expect(await look(one, minutes), `${restarts} ${minutes}`).toEqual([says === "partial" ? [new Date(at + 10 * MIN).toISOString()] : [], says]);
    }
  }
  dir = mkdtempSync(path.join(tmpdir(), "stay-"));
  files = { again };
  expect(await look(answer, 65)).toEqual([[new Date(at + 10 * MIN).toISOString()], "whole"]);
  await new Promise((r) => setTimeout(r, WRITE_MS * 20));
  expect(await look(reader(list, WRITE_MS), 600)).toEqual([[new Date(at + 10 * MIN).toISOString()], "whole"]);
});

/** Germany's: one archive with all that holds now. */
describe("an archive with a broken file in it", () => {
  const de = sourceOf("de")!;
  const [one, two] = [fixture("de-gusts-with-hole-above-800m"), fixture("de-coast-no-end-no-shape")];
  function archive(...all: string[]): Buffer {
    const [parts, table]: [Buffer[], Buffer[]] = [[], []];
    let at = 0;
    for (const text of all) {
      const raw = Buffer.from(text);
      const body = deflateRawSync(raw);
      const [head, row] = [Buffer.alloc(31), Buffer.alloc(47)];
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(8, 8);
      head.writeUInt16LE(1, 26);
      row.writeUInt32LE(0x02014b50, 0);
      row.writeUInt16LE(8, 10);
      row.writeUInt32LE(crc32(raw), 16);
      row.writeUInt32LE(body.length, 20);
      row.writeUInt32LE(raw.length, 24);
      row.writeUInt16LE(1, 28);
      row.writeUInt32LE(at, 42);
      parts.push(head, body);
      table.push(row);
      at += head.length + body.length;
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(all.length, 10);
    end.writeUInt32LE(at, 16);
    return Buffer.concat([...parts, ...table, end]);
  }
  it("nothing we had is lost, though another one was broken all the time: it's told as maybe withdrawn, and goes with a whole archive", async () => {
    const now = Date.parse("2026-12-28T20:30:00Z");
    let all = archive(one, two, "<x");
    const answer = reader(async () => ({ body: all, tag: null }), WRITE_MS);
    const look = async (minutes: number) => {
      const got = await answer({ source: "de", now: now + minutes * MIN, dir });
      if ("failed" in got) throw new Error(got.failed);
      return [got.warnings.length, got.warnings.filter((w) => w.maybeWithdrawn).length, tellsOf(got.read, de, now + minutes * MIN).is];
    };
    expect(await look(0)).toEqual([2, 0, "partial"]);
    all = archive(one, "<x", "<x");
    expect(await look(3)).toEqual([2, 1, "partial"]);
    all = archive(one);
    expect(await look(6)).toEqual([1, 0, "whole"]);
    // All of a sudden nothing at all.
    all = archive();
    expect(await look(9)).toEqual([1, 1, "partial"]);
    all = archive(one);
    expect(await look(12)).toEqual([1, 0, "whole"]);
  });
});

/** A list that keeps what's over: Botswana's, with Iceland's words. */
describe("a list of what was sent", () => {
  const feed = (sourceOf("bw")!.feed as { urls: readonly string[] }).urls[0]!;
  const host = new URL(feed).origin;
  const real = fixture("bw-heat-2");
  const ID = /<cap:identifier>([^<]+)/.exec(real)![1]!;
  const at = Date.parse("2026-12-28T14:00:00Z");
  /** After the end that all of these have. */
  const OVER = Date.parse("2026-12-29T12:30:00Z");
  const next = (id: string, type: string, names: string, minutes: number) =>
    real.replace(ID, id).replace(/<cap:msgType>[^<]*/, `<cap:msgType>${type}`).replace(/<cap:sent>[^<]*/, `<cap:sent>${new Date(at - HOUR + minutes * MIN).toISOString().replace(".000Z", "+00:00")}`).replace("<cap:scope>Public</cap:scope>", `<cap:scope>Public</cap:scope><cap:references>x,${names},2026-12-28T10:00:00+00:00</cap:references>`);
  const list: Ask = async (url) => {
    if (url === feed) return { body: Buffer.from(`<rss><channel>${Object.keys(files).map((n) => `<item><link>${host}/${n}</link></item>`).join("")}</channel></rss>`), tag: null };
    const file = files[url.split("/").at(-1)!];
    if (!file) throw new Error("timeout");
    return { body: Buffer.from(file), tag: null };
  };
  const begin = () => {
    const answer = reader(list, WRITE_MS);
    return async (now: number) => {
      const got = await answer({ source: "bw", now, dir });
      if ("failed" in got) throw new Error(got.failed);
      return { ids: got.warnings.map((w) => w.id.slice(3)).sort(), doubt: got.warnings.filter((w) => w.maybeWithdrawn).map((w) => w.id.slice(3)) };
    };
  };
  const written = () => new Promise((r) => setTimeout(r, WRITE_MS * 20));

  for (const [type, left] of [["Update", ["b"]], ["Cancel", []]] as const)
    it(`one that was taken back (${type}) doesn't come back after a restart, though the message that did it doesn't come, until its address is gone`, async () => {
      files = { a: real, b: next("b", type, ID, 1) };
      expect((await begin()(at)).ids).toEqual(left);
      await written();
      files = { a: real, b: null };
      const again = begin();
      expect((await again(at + MIN)).ids).toEqual(left);
      await written();
      // A second time, and with the message itself gone from the list, once it was over: it was seen until then.
      await begin()(OVER - 5 * MIN);
      await written();
      files = { a: real.replace(/<cap:expires>[^<]*/, "<cap:expires>2026-12-31T00:00:00+00:00"), z: null };
      expect((await begin()(OVER)).ids).toEqual([]);
      await written();
      files = { a: real.replace(/<cap:expires>[^<]*/, "<cap:expires>2026-12-31T00:00:00+00:00") };
      const late = begin();
      expect(await late(OVER + MIN)).toEqual({ ids: [], doubt: [] });
      // Its address goes and comes back within a day: still taken back. After a day it's forgotten.
      files = { y: next("y", "Alert", "", 0) };
      await late(OVER + 2 * MIN);
      files = { a: real.replace(/<cap:expires>[^<]*/, "<cap:expires>2026-12-31T00:00:00+00:00") };
      expect((await late(OVER + 19 * HOUR)).ids).toEqual([]);
    });

  it("a cancellation that leaves the list before its own end, with the old one still there: that one is shown again, in doubt", async () => {
    files = { a: real, b: next("b", "Cancel", ID, 1) };
    const look = begin();
    expect((await look(at)).ids).toEqual([]);
    // Its address is gone, whatever else is missing.
    files = { a: real, z: null };
    expect(await look(at + MIN)).toEqual({ ids: [ID], doubt: [ID] });
    files = { a: real };
    for (const again of [look, look]) expect(await again(at + 2 * MIN)).toEqual({ ids: [ID], doubt: [ID] });
    await written();
    expect(await begin()(at + 3 * MIN)).toEqual({ ids: [ID], doubt: [ID] });
    // And there it is again.
    files = { a: real, b: next("b", "Cancel", ID, 1) };
    expect((await look(at + 4 * MIN)).ids).toEqual([]);
  });

  it("one that left while the service was out counts as gone too soon as well, but not one that was seen to its end", async () => {
    // The cancellation ends at 12:00 on Dec 29; the old one goes on.
    const long = real.replace(/<cap:expires>[^<]*/, "<cap:expires>2026-12-31T00:00:00+00:00");
    const end = Date.parse("2026-12-29T12:00:00Z");
    for (const [last, doubt] of [[end - 40 * MIN, [ID]], [end - 4 * MIN, [ID]], [end + MIN / 2, []]] as const) {
      dir = mkdtempSync(path.join(tmpdir(), "stay-"));
      files = { a: long, b: next("b", "Cancel", ID, 1) };
      const look = begin();
      await look(at);
      await look(last);
      files = { a: long };
      expect(await look(end + MIN)).toEqual({ ids: doubt, doubt });
      expect(await look(end + 6 * MIN)).toEqual({ ids: doubt, doubt });
    }
  });

  it("an update that was replaced in its turn has done its work: the first one stays away", async () => {
    files = { a: real, b: next("b", "Update", ID, 1) };
    const look = begin();
    expect((await look(at)).ids).toEqual(["b"]);
    files = { a: real, c: next("c", "Update", "b", 2) };
    expect(await look(at + 3 * MIN)).toEqual({ ids: ["c"], doubt: [] });
    files = { a: real };
    expect((await look(at + 4 * MIN)).ids).toEqual([]);
  });

  it("one that comes only after its cancellation has left too soon is shown, in doubt", async () => {
    files = { a: null, b: next("b", "Cancel", ID, 1) };
    const look = begin();
    await look(at);
    files = { a: null };
    await look(at + 5 * MIN);
    files = { a: real };
    expect(await look(at + 10 * MIN)).toEqual({ ids: [ID], doubt: [ID] });
  });

  it("the old one counts as there under another address too, once its cancellation is taken back", async () => {
    files = { a: real, b: next("b", "Cancel", ID, 1) };
    const look = begin();
    expect((await look(at)).ids).toEqual([]);
    files = { again: real };
    for (const m of [1, 2]) expect(await look(at + m * MIN)).toEqual({ ids: [ID], doubt: [ID] });
  });

  it("a cancellation that is older than what it names: meant where it gives its time, else in doubt; another one's time makes it a new one", async () => {
    const own = Date.parse(/<cap:sent>([^<]+)/.exec(real)![1]!);
    const cancel = (time: string) => next("b", "Cancel", "IT", 0).replace(/<cap:sent>[^<]*/, `<cap:sent>${new Date(own - 30 * MIN).toISOString().replace(".000Z", "+00:00")}`).replace(/<cap:references>[^<]*/, `<cap:references>x,${ID}${time}`);
    const iso = (t: number) => `,${new Date(t).toISOString().replace(".000Z", "+00:00")}`;
    for (const [time, says] of [[iso(own), { ids: [], doubt: [] }], ["", { ids: [ID], doubt: [ID] }], [iso(own - HOUR), { ids: [ID], doubt: [ID] }]] as const) {
      dir = mkdtempSync(path.join(tmpdir(), "stay-"));
      files = { a: real, b: cancel(time) };
      expect(await begin()(at), time).toEqual(says);
      files = { b: cancel(time), a: real };
      expect(await begin()(at), time).toEqual(says);
    }
    // The one it means was sent an hour before, and is there.
    const first = real.replace(/<cap:sent>[^<]*/, `<cap:sent>${iso(own - HOUR).slice(1)}`);
    files = { first, a: real, b: cancel(iso(own - HOUR)) };
    const look = begin();
    expect(await look(at)).toEqual({ ids: [ID], doubt: [] });
    // Or was there.
    files = { a: real, b: cancel(iso(own - HOUR)) };
    expect(await look(at + MIN)).toEqual({ ids: [ID], doubt: [] });
  });

  it("a later cancellation or all-clear under the very same identifier is its last word", async () => {
    const last = (type: string) => next(ID, type, ID, 30);
    for (const file of [last("Cancel"), last("Update").replace("<cap:urgency>", "<cap:responseType>AllClear</cap:responseType><cap:urgency>")]) {
      dir = mkdtempSync(path.join(tmpdir(), "stay-"));
      files = { a: real, b: file };
      expect((await begin()(at)).ids).toEqual([]);
      files = { b: file, a: real };
      const look = begin();
      expect((await look(at)).ids).toEqual([]);
      files = { b: file, a: null };
      expect((await look(at + MIN)).ids).toEqual([]);
    }
  });

  it("one sent anew in the round in which the old one is cancelled is sure at once", async () => {
    const own = Date.parse(/<cap:sent>([^<]+)/.exec(real)![1]!);
    const iso = (t: number) => new Date(t).toISOString().replace(".000Z", "+00:00");
    files = { a: real };
    const look = begin();
    await look(at);
    files = { b: next("b", "Cancel", "IT", 0).replace(/<cap:sent>[^<]*/, `<cap:sent>${iso(own + 5 * MIN)}`).replace(/<cap:references>[^<]*/, `<cap:references>x,${ID},${iso(own)}`), again: real.replace(/<cap:sent>[^<]*/, `<cap:sent>${iso(own + 6 * MIN)}`) };
    // And it stays so for as long as the cancellation is listed, over a restart too.
    for (const minutes of [5, 10, 15]) expect(await look(at + minutes * MIN), `${minutes}`).toEqual({ ids: [ID], doubt: [] });
    await written();
    for (const again = begin(), minutes = [20, 25]; minutes.length; ) expect(await again(at + minutes.shift()! * MIN)).toEqual({ ids: [ID], doubt: [] });
  });

  it("remembers only so many", () => {
    const m = (id: string, about: string[]) => ({ id, status: "Actual", type: "Cancel", about, sent: at, subject: "", speaks: [], until: null, warnings: [] });
    const many = takenBy({}, new Map([[m("x", Array.from({ length: 5_000 }, (_, i) => `n${i}`)), "x"]]), new Map([["x", at]]), at, true);
    expect(Object.keys(many)).toHaveLength(500);
  });

  it("nor does one that was taken back before it ever came itself", async () => {
    files = { a: null, b: next("b", "Cancel", ID, 1) };
    expect((await begin()(at)).ids).toEqual([]);
    await written();
    files = { a: real, b: null };
    const again = begin();
    expect((await again(at + MIN)).ids).toEqual([]);
    await written();
    files = { a: real };
    // And by its cancellation's leaving too soon it's as with any other.
    expect(await begin()(at + 2 * MIN)).toEqual({ ids: [ID], doubt: [ID] });
  });

  for (const type of ["Update", "Cancel"])
    it(`a later ${type} for the same places that names only one we never had puts a doubt on it; one that names a known one doesn't`, async () => {
      files = { a: real };
      const look = begin();
      await look(at);
      await written();
      files = { a: null, c: next("c", type, "between", 5), other: null };
      expect((await begin()(at + MIN)).doubt).toEqual([ID]);
      // Another one of the same places, read once and long gone: that's whom this one means.
      files = { a: real, y: next("y", "Alert", "", 0) };
      const second = begin();
      await second(at + 2 * MIN);
      files = { a: real };
      await second(at + 3 * MIN);
      await written();
      files = { a: null, c: next("c", type, "y", 5), other: null };
      const got = await begin()(at + 4 * MIN);
      expect(got.ids).toContain(ID);
      expect(got.doubt).toEqual([]);
    });
});

it("where there are more than can be told, those that were read come before those that only stay", () => {
  const w = (id: string, severity: string) => ({ warning: { id, severity, area: null, level: null } as unknown as WorldWarning, exact: [], words: [] });
  const out = [...Array.from({ length: 2_000 }, (_, i) => w(`old${i}`, "Extreme")), ...Array.from({ length: 2_000 }, (_, i) => w(`new${i}`, "Minor"))];
  const got = answered("mx", { read: { readAt: NOW, madeAt: null, unread: 1, undrawn: 0, newestAt: null }, out, stayed: Object.fromEntries(out.slice(0, 2_000).map((o) => [o.warning.id, NOW])) });
  expect([got.warnings.length, got.warnings.filter((x) => x.id.startsWith("new")).length, got.read.unread, got.warnings[0]!.id]).toEqual([3_000, 2_000, 1_001, "old0"]);
});

it("thousands that stay beside thousands that were read, with hundreds of places each: at once", () => {
  const where = Array.from({ length: 200 }, (_, i) => `Kreis ${i}`);
  const warning = (id: string, n: number) => ({ id: `mx:${id}`, danger: "wind", where: [...where, String(n)], sent: "2026-12-29T10:00:00Z", ends: null, begins: null, level: null, severity: "Minor" }) as unknown as WorldWarning;
  const before = { out: Array.from({ length: 3_000 }, (_, i) => ({ warning: warning(`old${i}`, i), exact: [], words: [] })), warnings: Array.from({ length: 3_000 }, (_, i) => warning(`old${i}`, i)), at: NOW, stayed: {}, trail: null };
  const messages = Array.from({ length: 2_000 }, (_, i) => ({ id: `new${i}`, status: "Actual", type: "Update", about: ["nobody"], sent: Date.parse("2026-12-29T11:00:00Z"), subject: "", speaks: [speaksOf(warning("", i))], until: null, warnings: [] }));
  const began = performance.now();
  const { out } = staying(before, Date.parse("2026-12-29T12:00:00Z"), { id: "mx", lists: "sent" }, { out: [], messages, gone: new Map(), doubted: new Map(), at: NOW, named: new Map([["x", NOW]]), gaps: ["x"] });
  expect(performance.now() - began).toBeLessThan(1_000);
  expect([out.length, out.filter((o) => o.warning.maybeWithdrawn).length]).toEqual([3_000, 2_000]);
});

describe("Japan", () => {
  const jp = sourceOf("jp")!;
  const feed = jp.feed as Extract<typeof jp.feed, { kind: "jma" }>;
  const web: Record<string, string | null> = {};
  const japan: Ask = async (url) => {
    if (url === feed.url || url === feed.week) return { body: Buffer.from(`<feed xmlns="x">${Object.keys(web).map((n) => `<entry><id>${feed.files}${n}.xml</id></entry>`).join("")}</feed>`), tag: null };
    const file = web[url.slice(feed.files.length, -4)];
    if (!file) throw new Error("timeout");
    return { body: Buffer.from(file), tag: null };
  };
  const names = (got: Answered) => ("failed" in got ? got.failed : got.warnings.map((w) => w.names.en));
  it("an office whose newest file can't be had after a restart keeps its last state, until that is read", async () => {
    const at = Date.parse("2026-12-28T21:30:00Z");
    web["20261228210314_0_VPWW61_180000"] = fixture("jp-thunder-snow");
    web["20261228200000_0_VPWW57_014100"] = fixture("jp-storm-surge-level-4");
    const first = await reader(japan, WRITE_MS)({ source: "jp", now: at, dir });
    expect(names(first)).toHaveLength(3);
    await vi.waitFor(() => expect(readdirSync(dir)).toEqual([NAME]));
    web["20261228212000_0_VPWW57_014100"] = null;
    web["20261228210314_0_VPWW61_180000"] = null;
    const second = reader(japan, WRITE_MS);
    const got = await second({ source: "jp", now: at, dir });
    expect(names(got)).toEqual(names(first));
    // Both offices are read anew after a start.
    expect("failed" in got ? 0 : got.read.unread).toBe(2);
    web["20261228210314_0_VPWW61_180000"] = fixture("jp-thunder-snow");
    web["20261228212000_0_VPWW57_014100"] = fixture("jp-storm-surge-over");
    const third = await second({ source: "jp", now: at, dir });
    expect(names(third)).toHaveLength(2);
    expect("failed" in third ? 1 : third.read.unread).toBe(0);
  });
});
