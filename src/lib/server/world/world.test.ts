import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { crc32, deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("node:child_process", async (original) => ({ ...(await original<typeof import("node:child_process")>()), fork: vi.fn() }));
import type { WorldSource } from "../../world/sources";
import { sourceOf } from "../../world/sources";
import { placeIn } from "../../world/shape";
import { tellsOf } from "../../world/tells";
import { placeNow } from "./answer";
import { answered } from "./answered";
import { knownOf, put } from "./keep";
import { countriesOf, countryAt } from "./country-at";
import { gather, limited, load, newMemory, type Ask } from "./gather";
import { unzip } from "./zip";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`));
const NOW = Date.parse("2026-12-28T20:30:00Z");

/** As small as a real one: a local header and the body for each, then the table. */
function zip(files: Buffer[], lie: { size?: number; sum?: number } = {}): Buffer {
  const parts: Buffer[] = [];
  const table: Buffer[] = [];
  let at = 0;
  for (const f of files) {
    const body = deflateRawSync(f);
    const head = Buffer.alloc(31);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(8, 8);
    head.writeUInt16LE(1, 26);
    const row = Buffer.alloc(47);
    row.writeUInt32LE(0x02014b50, 0);
    row.writeUInt16LE(8, 10);
    row.writeUInt32LE(lie.sum ?? crc32(f), 16);
    row.writeUInt32LE(body.length, 20);
    row.writeUInt32LE(lie.size ?? f.length, 24);
    row.writeUInt16LE(1, 28);
    row.writeUInt32LE(at, 42);
    parts.push(head, body);
    table.push(row);
    at += head.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, ...table, end]);
}

describe("a zip", () => {
  const room = { files: 10, bytes: 1_000_000 };
  it("null for a file that isn't what its sum says, and the others all the same", () => expect(unzip(zip([Buffer.from("a")], { sum: 5 }), room)).toEqual([null]));
  it("gives its files", () => expect(unzip(zip([Buffer.from("a"), Buffer.from("bc")]), room).map(String)).toEqual(["a", "bc"]));
  it("is refused when it's broken, holds too much, or lies about its size", () => {
    const bomb = zip([Buffer.alloc(5_000_000)], { size: 10 });
    for (const z of [Buffer.from("no zip"), Buffer.alloc(0), zip([Buffer.from("abc")]).subarray(5), bomb, zip(Array(11).fill(Buffer.from("a"))), zip([Buffer.alloc(600_000), Buffer.alloc(600_000)])]) expect(() => unzip(z, room)).toThrow();
  });
});

describe("one source", () => {
  const LIST = "https://api.met.no/weatherapi/metalerts/2.0/current.xml";
  const no = sourceOf("no") as WorldSource;
  const rss = (...links: string[]) => Buffer.from(`<rss version="2.0"><channel>${links.map((l) => `<item><title>x</title><link>${l}</link></item>`).join("")}</channel></rss>`);
  /** `web`: what each address answers; asked for in order. */
  const from = (web: Record<string, Buffer | Error>) => {
    const asked: string[] = [];
    const how: Ask = async (url) => {
      asked.push(url);
      const a = web[url];
      if (!a || a instanceof Error) throw a ?? new Error("404");
      return { body: a, tag: null };
    };
    return { how, asked };
  };
  const [A, B] = ["https://api.met.no/a", "https://api.met.no/b"];

  it("loads each file of a list once, and a warning goes when a whole list lacks it", async () => {
    const web: Record<string, Buffer> = { [LIST]: rss(A, B), [A]: fixture("no-blowing-snow"), [B]: fixture("no-cancel-green") };
    const { how, asked } = from(web);
    const memory = newMemory();
    const got = await gather(no, memory, NOW, how);
    expect(got.out).toHaveLength(1);
    expect(got.read).toMatchObject({ readAt: NOW, unread: 0, undrawn: 0 });
    await gather(no, memory, NOW, how);
    expect(asked).toEqual([LIST, A, B, LIST]);
    web[LIST] = rss(B);
    expect((await gather(no, memory, NOW, how)).out).toEqual([]);
  });

  it("a list that can't be had or is something else throws, so what was known stays; it's never read as none", async () => {
    for (const list of [new Error("503"), Buffer.from("<html><body>Down</body></html>"), Buffer.from(""), Buffer.from("<rss></rss>")]) await expect(gather(no, newMemory(), NOW, from({ [LIST]: list }).how)).rejects.toThrow();
  });

  it("a file that can't be had is missed and asked for again; one that can't be read is counted; one from elsewhere isn't loaded", async () => {
    const web: Record<string, Buffer | Error> = { [LIST]: rss(A, B, "https://elsewhere.example/c"), [A]: new Error("timeout"), [B]: Buffer.from("<alert>") };
    const { how, asked } = from(web);
    const memory = newMemory();
    expect((await gather(no, memory, NOW, how)).read.unread).toBe(3);
    web[A] = fixture("no-blowing-snow");
    const again = await gather(no, memory, NOW, how);
    expect([again.read.unread, again.out.length]).toEqual([2, 1]);
    expect(asked).not.toContain("https://elsewhere.example/c");
  });

  it("an Atom list: by the link to the file, only what's recent; and one that says there's nothing", async () => {
    const mx = sourceOf("mx") as WorldSource;
    const url = (mx.feed as { urls: readonly string[] }).urls[0]!;
    const entry = (file: string, at: string) => `<entry><id>x</id><updated>${at}</updated><link rel="alternate" type="application/cap+xml" href="${file}"/></entry>`;
    const [a, old] = ["https://smn.conagua.gob.mx/a.xml", "https://smn.conagua.gob.mx/old.xml"];
    const { how, asked } = from({ [url]: Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">${entry(a, "2026-12-27T22:00:00-06:00")}${entry(old, "2026-10-01T00:00:00Z")}</feed>`), [a]: fixture("mx-ends-in-august") });
    const got = await gather(mx, newMemory(), NOW, how);
    expect([got.out.length, got.read.unread, got.read.newestAt]).toEqual([1, 0, Date.parse("2026-12-28T04:00:00Z")]);
    expect(asked).toEqual([url, a]);
    const nothing = await gather(mx, newMemory(), NOW, from({ [url]: Buffer.from(`<feed><entry><updated>2026-12-28T20:00:00Z</updated><link href="${url}"/></entry></feed>`) }).how);
    expect([nothing.out.length, nothing.read.unread]).toEqual([0, 0]);
  });

  it("a page in a file's place is asked for again, and counted until it's the file", async () => {
    const web: Record<string, Buffer> = { [LIST]: rss(A), [A]: Buffer.from("<!DOCTYPE html><html></html>") };
    const memory = newMemory();
    const { how } = from(web);
    expect((await gather(no, memory, NOW, how)).read.unread).toBe(1);
    web[A] = fixture("no-blowing-snow");
    const again = await gather(no, memory, NOW, how);
    expect([again.out.length, again.read.unread]).toEqual([1, 0]);
  });

  it("Germany's zip: all in it, and one broken file doesn't take the rest along", async () => {
    const de = sourceOf("de") as WorldSource;
    const url = (de.feed as { url: string }).url;
    const { out, read } = await gather(de, newMemory(), NOW, from({ [url]: zip([fixture("de-gusts-with-hole-above-800m"), Buffer.from("<x"), fixture("de-coast-no-end-no-shape")]) }).how);
    expect([out.length, read.unread, read.undrawn]).toEqual([2, 1, 0]);
  });

  it("Germany's coasts, seas and lakes come by a number: in its own outlines, on the shore and never inland; a number we don't know stays undrawn", async () => {
    const de = sourceOf("de") as WorldSource;
    const url = (de.feed as { url: string }).url;
    const of = async (...numbers: string[]) => {
      const file = fixture("de-coast-no-end-no-shape").toString().replace(/<area>.*?<\/area>/gs, (area) => numbers.map((n) => area.replace("501000007", n)).join(""));
      const { out, read } = await gather(de, newMemory(), NOW, from({ [url]: zip([Buffer.from(file)]) }).how);
      return { ...out[0]!, undrawn: read.undrawn };
    };
    const baltic = await of("501000007");
    expect(baltic.warning.area?.by).toBe("regions");
    const at = { Warnemünde: [54.18, 12.08], Kiel: [54.32, 10.14], Frankfurt: [50.11, 8.68] } as const;
    expect(Object.values(at).map(([lat, lon]) => placeIn(baltic.exact, { lat, lon }, 10))).toEqual(["near", null, null]);
    // The island itself is cut out of its sea.
    const sea = (await of("501000002")).exact;
    expect([[54.18, 7.89], [54.2, 7.7]].map(([lat, lon]) => placeIn(sea, { lat: lat!, lon: lon! }, 10))).toEqual(["near", "inside"]);
    expect(placeIn((await of("208438000")).exact, { lat: 47.6, lon: 9.35 }, 10)).toBe("inside");
    // Beside drawn ones too, where the towns' numbers say nothing more.
    const mixed = async (number: string) => {
      const file = fixture("de-gusts-with-hole-above-800m").toString().replaceAll("</info>", `<area><areaDesc>x</areaDesc><geocode><valueName>WARNCELLID</valueName><value>${number}</value></geocode></area></info>`);
      const { out, read } = await gather(de, newMemory(), NOW, from({ [url]: zip([Buffer.from(file)]) }).how);
      return [read.undrawn, out[0]!.warning.area?.by, placeIn(out[0]!.exact, { lat: 54.2, lon: 7.7 }, 10)];
    };
    expect([await mixed("501000002"), await mixed("501999999"), await mixed("808111000")]).toEqual([[0, "drawn", "inside"], [1, "drawn", null], [0, "drawn", null]]);
    expect(await of("constructor")).toMatchObject({ undrawn: 1, warning: { area: null } });
    expect(await of("501999999")).toMatchObject({ undrawn: 1, warning: { area: null } });
    expect(await of("501000007", "501999999")).toMatchObject({ undrawn: 1, warning: { area: { by: "regions", lacking: true } } });
  });
});

describe("what the helper hands over", () => {
  it("tells who stands in a splinter, far from all that is drawn or a warning's only shape", async () => {
    const no = sourceOf("no") as WorldSource;
    const list = (no.feed as { urls: readonly string[] }).urls[0]!;
    const file = "https://api.met.no/a";
    const large = "60,8 60,9 61,9 61,8 60,8";
    // 30 m, some 60 km south of it.
    const splinter = "59.45,8.5 59.4503,8.5 59.4503,8.5003 59.45,8.5";
    vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
    const told = async (...polygons: string[]) => {
      const cap = fixture("no-blowing-snow").toString().replace(/<polygon>[^<]*<\/polygon>/g, polygons.map((p) => `<polygon>${p}</polygon>`).join(""));
      const got = await gather(no, newMemory(), NOW, async (url) => ({ body: Buffer.from(url === list ? `<rss version="2.0"><channel><item><link>${file}</link></item></channel></rss>` : cap), tag: null }));
      put("no", answered("no", got));
      const { warnings, empty } = await placeNow({ lat: 59.4501, lon: 8.5001 });
      return { is: warnings.map((w) => !w.near), empty, pack: knownOf("no")!.pack !== null };
    };
    expect(await told(large, splinter)).toEqual({ is: [true], empty: false, pack: true });
    expect(await told(splinter)).toEqual({ is: [true], empty: false, pack: false });
    expect(await told(large)).toEqual({ is: [], empty: true, pack: true });
    vi.useRealTimers();
  });
});

describe("which country", () => {
  it("a place is in", () => {
    const at = { DE: [52.52, 13.4], NO: [59.91, 10.75], EC: [-0.18, -78.47], EG: [30.04, 31.24], US: [35.2, -97.4], CA: [45.42, -75.7], JP: [35.68, 139.7], XK: [42.66, 21.16] } as const;
    for (const [code, [lat, lon]] of Object.entries(at)) expect([code, countryAt({ lat, lon })]).toEqual([code, code]);
    expect(countryAt({ lat: 40, lon: -40 })).toBeNull();
  });
  it("on both sides of the date line, and not all the way around the globe between them", () => {
    const at = { IS: [[65.68, -18.1], [66.07, -23.13]], NO: [[69.5, 25]], RU: [[66.5, 178], [66.2, -172], [55.75, 37.6]], FJ: [[-16.6, 179.2], [-16.85, -179.95]], CA: [[69.5, -110]], US: [[66.9, -157]], FI: [[68.9, 27]], NZ: [[-43.95, -176.55]] } as const;
    for (const [code, places] of Object.entries(at)) for (const [lat, lon] of places) expect([code, lat, countryAt({ lat, lon })]).toEqual([code, lat, code]);
  });
  it("and which are near: at a border both, on a shore its land", () => {
    expect(countriesOf({ lat: 47.56, lon: 7.59 }).near.sort()).toEqual(["CH", "DE", "FR"]);
    expect(countriesOf({ lat: 54.18, lon: 7.89 }).home).toEqual(["DE"]);
    expect(countriesOf({ lat: 40, lon: -40 }).home).toEqual([]);
  });
});

describe("the keeper", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("asks nobody anywhere but on our own server", async () => {
    const { kept } = await import("./keep");
    for (const [k, v] of [["VERCEL", "1"], ["ON_DEMAND", "1"], ["BUILD_TARGET", "desktop"], ["WORLD_WARNINGS", "off"], ["WORLD_WARNINGS", "Off "]] as const) {
      vi.stubEnv(k, v);
      expect(kept()).toBe(false);
      vi.unstubAllEnvs();
    }
    expect(kept()).toBe(true);
    vi.stubEnv("WORLD_WARNINGS", "on");
    expect(kept()).toBe(true);
  });

  it("switched off, it answers that it hasn't looked, never that there are none, and starts nothing", async () => {
    const { fork } = await import("node:child_process");
    const { mapNow, placeNow } = await import("./answer");
    vi.stubEnv("WORLD_WARNINGS", "off");
    expect(await mapNow()).toEqual({ off: true, waiting: [], sources: [] });
    expect(await placeNow({ lat: 59.9, lon: 10.7 })).toMatchObject({ off: true, empty: false, without: true, sources: [], warnings: [] });
    expect(fork).not.toHaveBeenCalled();
  });
});

describe("a source that behaves badly", () => {
  const no = sourceOf("no") as WorldSource;
  const LIST = "https://api.met.no/weatherapi/metalerts/2.0/current.xml";
  const file = "https://api.met.no/a";
  const good = Buffer.from(`<rss version="2.0"><channel><item><link>${file}</link></item></channel></rss>`);

  it("a page in its list's place is forgotten: the next question isn't 'has it changed since'", async () => {
    const memory = newMemory();
    const since: (string | null)[] = [];
    let list = good;
    let tag = "Mon, 28 Dec 2026 20:00:00 GMT";
    const how: Ask = async (url, _, s) => {
      if (url === file) return { body: fixture("no-blowing-snow"), tag: null };
      since.push(s);
      return s === tag ? "same" : { body: list, tag };
    };
    expect((await gather(no, memory, NOW, how)).out).toHaveLength(1);
    [list, tag] = [Buffer.from("<html></html>"), "Mon, 28 Dec 2026 20:10:00 GMT"];
    await expect(gather(no, memory, NOW, how)).rejects.toThrow("not a list");
    [list, tag] = [good, "Mon, 28 Dec 2026 20:00:00 GMT"];
    expect((await gather(no, memory, NOW, how)).out).toHaveLength(1);
    expect(since).toEqual([null, tag, tag]);
  });

  it("is left alone until its bad answer has run out, and not after a good one", async () => {
    const memory = newMemory();
    const asked: string[] = [];
    let body = Buffer.from("<html></html>");
    const how: Ask = async (url) => (asked.push(url), url === file ? { body: fixture("no-blowing-snow"), tag: null } : { body, tag: null, goodMs: 65_000 });
    await expect(gather(no, memory, NOW, how)).rejects.toThrow("not a list");
    body = good;
    await expect(gather(no, memory, NOW + 30_000, how)).rejects.toThrow("too soon");
    expect(asked).toHaveLength(1);
    await gather(no, memory, NOW + 66_000, how);
    await gather(no, memory, NOW + 67_000, how);
    expect(asked.filter((u) => u === LIST)).toHaveLength(3);
  });

  it("one with an entry that has no time and can't be read isn't called empty, one with nothing in it is", async () => {
    const nz = sourceOf("nz")!;
    const feed = (entry: string) => Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">${entry}</feed>`);
    const tells = async (entry: string, body: Buffer | null) => {
      const { read } = await gather(nz, newMemory(), NOW, async (url) => {
        if (url === "https://alerts.metservice.com/cap/atom") return { body: feed(entry), tag: null };
        if (!body) throw new Error("refused");
        return { body, tag: null };
      });
      return tellsOf(read, nz, NOW).is;
    };
    const entry = '<entry><title>Heavy Rain Warning</title><link href="https://alerts.metservice.com/cap/alert?id=1"/></entry>';
    expect(await tells(entry, null)).toBe("partial");
    expect(await tells(entry, Buffer.from("<html></html>"))).toBe("partial");
    expect(await tells(entry.replace("alerts.metservice.com", "elsewhere.example"), null)).toBe("partial");
    expect(await tells("", null)).toBe("quiet");
  });

  it("one that sends its body byte by byte is given up in time", async () => {
    const server = createServer((_, res) => {
      const drip = setInterval(() => res.write("x"), 20);
      res.on("close", () => clearInterval(drip));
    }).listen(0, "127.0.0.1");
    await new Promise((r) => server.once("listening", r));
    const began = Date.now();
    await expect(load(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, 1_000_000, null, 300)).rejects.toThrow();
    expect(Date.now() - began).toBeLessThan(2_000);
    server.closeAllConnections();
    server.close();
  });

  it("with more corners than anybody draws, the warning is there and the shape isn't", async () => {
    const got = await gather(no, newMemory(), NOW, async (url) => ({ body: url === file ? fixture("no-blowing-snow") : good, tag: null }));
    const { read, out } = limited(got, 3);
    expect(out[0]!.warning.area).toBeNull();
    expect([out.length, out[0]!.exact, read.undrawn]).toEqual([1, [], 1]);
    // The first in a list, the gravest, are drawn before the others.
    const two = limited({ ...got, out: [got.out[0]!, got.out[0]!] }, 40_000, got.out[0]!.exact.flat().reduce((n, r) => n + r.length / 2, 0));
    expect(two.out.map((o) => o.warning.area !== null)).toEqual([true, false]);
  });
});
