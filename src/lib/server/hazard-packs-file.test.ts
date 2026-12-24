import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WeatherAlert } from "../api/types";
import { parseWwa } from "../feeds/hazards";
import { heldShapes, type ListedAlert } from "../feeds/held-shapes";
import type { HazardsResponse } from "../feeds/hazards";
import { decodePack } from "../hazard-packs";
import { hazardPacker, packBody } from "./hazard-packs";
import { keepDir, readPacks, writePacks } from "./hazard-packs-file";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 24, 6);
const iso = (h: number) => new Date(NOW + h * HOUR).toISOString();
const wwa = (id: string, lon: number, event = "Wind Advisory") =>
  parseWwa({ features: [{ geometry: { type: "Polygon", coordinates: [[[lon, 35], [lon + 0.3, 35], [lon + 0.3, 35.5], [lon, 35]]] }, properties: { cap_id: id, prod_type: event, wfo: "KOUN", issuance: iso(-1), onset: null, expiration: iso(8), ends: iso(8), url: `https://api.weather.gov/alerts/${id}` } }] }, NOW)[0]!;
const list = (alerts: WeatherAlert[], extra: Partial<HazardsResponse> = {}): HazardsResponse => ({ alerts, updated: iso(0), failed: [], ...extra });
const bytesOf = (packer: ReturnType<typeof hazardPacker>) => packer.packs().map((id) => packBody(id)!);
const saved = (packs: Uint8Array<ArrayBuffer>[]) => packs.map((bytes) => ({ bytes, alerts: decodePack(bytes) }));

describe("the packs' file", () => {
  let dir: string;
  const file = () => path.join(dir, "hazard-packs.gz");
  beforeEach(() => void (dir = mkdtempSync(path.join(os.tmpdir(), "packs-"))));
  afterEach(() => {
    chmodSync(dir, 0o700);
    rmSync(dir, { recursive: true, force: true });
  });
  const packs = () => {
    const packer = hazardPacker();
    packer(list([wwa("a", -100), wwa("b", -90)]));
    return { nws: bytesOf(packer) };
  };

  it("brings back the very bytes, and leaves nothing else in the folder", async () => {
    expect(await writePacks(dir, packs(), NOW)).toBe(true);
    expect(readPacks(dir, NOW + HOUR)).toEqual(packs());
    expect(readdirSync(dir)).toEqual(["hazard-packs.gz"]);
  });

  it("is of no use after 6 hours, from the future, or in another format", async () => {
    await writePacks(dir, packs(), NOW);
    expect(readPacks(dir, NOW + 6 * HOUR)).not.toBeNull();
    expect(readPacks(dir, NOW + 6 * HOUR + 1)).toBeNull();
    expect(readPacks(dir, NOW - 2 * 60_000)).toBeNull();
    for (const other of [{ format: 2, at: NOW, packs: {} }, { at: NOW, packs: {} }, { format: 1, packs: {} }, { format: 1, at: NOW }, null, []]) {
      writeFileSync(file(), gzipSync(JSON.stringify(other)));
      expect(readPacks(dir, NOW), JSON.stringify(other)).toBeNull();
    }
  });

  it("is of no use when it's cut off anywhere, changed, empty, missing or far too big", async () => {
    expect(readPacks(dir, NOW)).toBeNull();
    await writePacks(dir, packs(), NOW);
    const whole = readFileSync(file());
    for (let n = 0; n < whole.length; n += 7) {
      writeFileSync(file(), whole.subarray(0, n));
      expect(readPacks(dir, NOW), `${n} bytes`).toBeNull();
    }
    for (let i = 20; i < whole.length - 8; i += 11) {
      const changed = Buffer.from(whole);
      changed[i]! ^= 0x55;
      writeFileSync(file(), changed);
      expect(readPacks(dir, NOW), `byte ${i}`).toBeNull();
    }
    writeFileSync(file(), Buffer.alloc(4_000_001));
    expect(readPacks(dir, NOW)).toBeNull();
    writeFileSync(file(), gzipSync(Buffer.alloc(60_000_000))); // small, and 60 MB unpacked
    expect(readPacks(dir, NOW)).toBeNull();
  });

  it("stays whole while two servers write and a third reads", async () => {
    const [one, two] = [packs(), { nws: [...packs().nws, ...packs().nws] }];
    await writePacks(dir, one, NOW);
    await writePacks(dir, one, NOW);
    let reads = 0;
    const writing = Promise.all([one, two, one, two].map(async (p) => { for (let i = 0; i < 25; i++) await writePacks(dir, p, NOW); }));
    let done = false;
    void writing.then(() => (done = true));
    while (!done) {
      expect([1, 2]).toContain(readPacks(dir, NOW)?.nws?.length);
      reads++;
      await new Promise((r) => setImmediate(r));
    }
    expect(reads).toBeGreaterThan(5);
  });

  it("doesn't matter when it can't be written, and the server's log says so once", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    for (let i = 0; i < 3; i++) expect(await writePacks(path.join(dir, "nowhere"), packs())).toBe(false);
    expect(said).toHaveBeenCalledTimes(1);
    expect(said.mock.calls[0]!.join(" ")).toContain("nowhere");
    said.mockRestore();
  });

  it("lies beside the releases on our server, and nowhere else by itself", () => {
    expect(keepDir("/opt/stormcentral/app/releases/0a1b2c", {})).toBe("/opt/stormcentral/app");
    expect(keepDir("/opt/stormcentral/app/releases/0a1b2c", { VERCEL: "1" })).toBeNull();
    expect(keepDir("/home/me/StormCentral", {})).toBeNull();
    expect(keepDir("/home/me/StormCentral", { KEEP_DIR: "/data" })).toBe("/data");
  });

  it("has leftovers of a stopped server taken away", async () => {
    const { keepPacks } = await import("./hazard-packs-file");
    const [old, now] = [path.join(dir, "hazard-packs.gz.77.new"), path.join(dir, "hazard-packs.gz.78.new")];
    for (const f of [old, now]) writeFileSync(f, "x");
    utimesSync(old, 0, 0);
    keepPacks(dir);
    expect(readdirSync(dir)).toEqual(["hazard-packs.gz.78.new"]);
  });

  /** An alert is kept as the version that wrote it made it. Has it other fields now? Then FORMAT has to go up, and this with it. */
  it("holds alerts with the fields of format 1", () => {
    expect(Object.keys(wwa("a", -100)).sort()).toEqual(
      ["area", "areaDesc", "category", "certainty", "color", "description", "effective", "ends", "event", "expires", "geometry", "hazards", "headline", "id", "instruction", "lean", "motion", "rank", "sender", "sent", "severity", "source", "tags", "urgency", "url"],
    );
  });
});

describe("a server started anew with its packs", () => {
  it("goes on with the same packs, and lists only what the new list names", () => {
    const before = hazardPacker();
    const alerts = Array.from({ length: 40 }, (_, i) => wwa(`w${i}`, -120 + i));
    const old = before(list(alerts));
    const after = hazardPacker(saved(bytesOf(before)));
    // Everything is read anew. One has ended meanwhile, and one is new.
    const now = [...alerts.slice(1).map((a) => JSON.parse(JSON.stringify(a)) as WeatherAlert), wwa("new", -80, "Tornado Warning")];
    const answer = after(list(now));
    expect(answer.packs.map((p) => p.id)).toEqual(expect.arrayContaining(old.packs.map((p) => p.id)));
    const shown = answer.packs.flatMap(({ id, gone }) => decodePack(packBody(id)!).filter((_, i) => !gone?.includes(i)));
    expect(shown.map((a) => a.id).sort()).toEqual(now.map((a) => a.id).sort());
    expect(answer.count).toBe(now.length);
  });

  it("lists nothing of them before there's a list, and doesn't give them up either", () => {
    const before = hazardPacker();
    const alerts = Array.from({ length: 10 }, (_, i) => wwa(`w${i}`, -120 + i));
    const old = before(list(alerts));
    const after = hazardPacker(saved(bytesOf(before)));
    expect(after(list([], { failed: ["nws"] }))).toMatchObject({ packs: [], count: 0, failed: ["nws"] });
    // The storm warnings come first: one of them, before the map's list.
    expect(after(list([wwa("w3", -117)], { failed: ["nws"] })).count).toBe(1);
    expect(after(list(alerts)).packs.map((p) => p.id)).toEqual(old.packs.map((p) => p.id));
  });
});

describe("shapes from before a restart", () => {
  const row = (id: string): ListedAlert => ({ id, zones: 1, rank: 1, end: Date.now() + HOUR });
  const source = (ids: string[]) => ({
    list: vi.fn(async () => ids.map(row)),
    storms: vi.fn(async () => ({ alerts: [], out: new Set<string>() })),
    shapes: vi.fn(async (which: string[] | "all") => (which === "all" ? ids : which).map((id) => ({ alert: { ...wwa(id, -90), ends: new Date(Date.now() + HOUR).toISOString() }, zones: 1 }))),
  });

  it("aren't loaded again, and an alert the list doesn't name isn't shown", async () => {
    const s = source(["kept", "new"]);
    const load = heldShapes(s, { ahead: true });
    load.restore([{ ...wwa("kept", -100), ends: new Date(Date.now() + HOUR).toISOString() }, { ...wwa("cancelled", -100), ends: new Date(Date.now() + HOUR).toISOString() }]);
    const { alerts, missing } = await load();
    expect(alerts.map((a) => a.id).sort()).toEqual(["kept", "new"]);
    expect(missing).toEqual([]);
    expect(s.shapes.mock.calls).toEqual([[["new"]]]);
  });

  it("show nothing while the list can't be had", async () => {
    const s = source([]);
    s.list.mockRejectedValue(new Error("down"));
    const load = heldShapes(s, { ahead: true });
    load.restore([wwa("kept", -100)]);
    expect(await load()).toMatchObject({ alerts: [], missing: null });
  });
});
