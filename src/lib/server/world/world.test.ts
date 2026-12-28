import { readFileSync } from "node:fs";
import path from "node:path";
import { deflateRawSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import type { WorldSource } from "../../world/sources";
import { sourceOf } from "../../world/sources";
import { countriesNear, countryAt } from "./country-at";
import { gather, newMemory, type Ask } from "./gather";
import { unzip } from "./zip";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`));
const NOW = Date.parse("2026-12-28T20:30:00Z");

/** As small as a real one: a local header and the body for each, then the table. */
function zip(files: Buffer[], lie: { size?: number } = {}): Buffer {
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

  it("Germany's zip: all in it, and one broken file doesn't take the rest along", async () => {
    const de = sourceOf("de") as WorldSource;
    const url = (de.feed as { url: string }).url;
    const { out, read } = await gather(de, newMemory(), NOW, from({ [url]: zip([fixture("de-gusts-with-hole-above-800m"), Buffer.from("<x"), fixture("de-coast-no-end-no-shape")]) }).how);
    expect([out.length, read.unread, read.undrawn]).toEqual([2, 1, 1]);
  });
});

describe("which country", () => {
  it("a place is in", () => {
    const at = { DE: [52.52, 13.4], NO: [59.91, 10.75], EC: [-0.18, -78.47], EG: [30.04, 31.24], US: [35.2, -97.4], CA: [45.42, -75.7], JP: [35.68, 139.7], XK: [42.66, 21.16] } as const;
    for (const [code, [lat, lon]] of Object.entries(at)) expect([code, countryAt({ lat, lon })]).toEqual([code, code]);
    expect(countryAt({ lat: 40, lon: -40 })).toBeNull();
  });
  it("and which are near: at a border both, on a shore its land", () => {
    expect(countriesNear({ lat: 47.56, lon: 7.59 }).sort()).toEqual(["CH", "DE", "FR"]);
    expect(countriesNear({ lat: 54.18, lon: 7.89 })).toEqual(["DE"]);
    expect(countriesNear({ lat: 40, lon: -40 })).toEqual([]);
  });
});

describe("the keeper", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("asks nobody anywhere but on our own server", async () => {
    const { kept } = await import("./keep");
    for (const [k, v] of [["VERCEL", "1"], ["ON_DEMAND", "1"], ["BUILD_TARGET", "desktop"]] as const) {
      vi.stubEnv(k, v);
      expect(kept()).toBe(false);
      vi.unstubAllEnvs();
    }
  });
});
