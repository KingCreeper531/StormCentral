import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { placeIn } from "../../world/shape";
import { sourceOf } from "../../world/sources";
import { tellsOf } from "../../world/tells";
import type { Answered } from "./answered";
import type { Ask } from "./gather";
import { NAME } from "./kept-lists";
import { reader } from "./reader";

const HOUR = 3_600_000;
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
  it("one whose update can't be had yet stays, and goes when it's read", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west, later: null };
    expect(await look()).toMatchObject({ ids: BOTH, tells: "partial" });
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

  it("beside an update of the same places that names only some we never had, it may have been withdrawn", async () => {
    files = { west, east };
    const look = start();
    await look();
    files = { west, later: later("Update", "is-IMO-between"), other: null };
    const { got, ids } = await look();
    expect(ids).toEqual([EAST_ID, "is-IMO-later", WEST_ID].sort());
    expect(got.warnings.filter((w) => w.maybeWithdrawn).map((w) => w.id)).toEqual([`is:${EAST_ID}`]);
  });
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
    expect("failed" in got ? 0 : got.read.unread).toBe(1);
    web["20261228212000_0_VPWW57_014100"] = fixture("jp-storm-surge-over");
    const third = await second({ source: "jp", now: at, dir });
    expect(names(third)).toHaveLength(2);
    expect("failed" in third ? 1 : third.read.unread).toBe(0);
  });
});
