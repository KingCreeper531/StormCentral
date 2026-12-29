import { deflateSync } from "node:zlib";
import { expect, it } from "vitest";
import { allInItaly, inItaly, IT_HEIGHT, IT_WIDTH, toItaly, touchesItaly } from "@/lib/radar/own/italy";
import { CLEAR, dbzOfLevel, levelOf, UNSEEN } from "@/lib/radar/own/levels";
import { liftStripes } from "@/lib/radar/own/stripes";
import { decodePng } from "../png";
import { ITALY, levelOfColor } from "./italy";
import { pictureOf, tileOf } from "./picture";

const T = Date.UTC(2026, 11, 28, 22, 40);
/** A made-up tile of theirs: one color all over, or by pixel. */
function tile(color: (x: number, y: number) => number[]): Uint8Array<ArrayBuffer> {
  const raw = Buffer.alloc(256 * (256 * 4 + 1));
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) raw.set(color(x, y), y * 1025 + 1 + x * 4);
  const part = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(type, 4, "latin1");
    data.copy(out, 8);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(256, 0);
  head.writeUInt32BE(256, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part("IHDR", head), part("IDAT", deflateSync(raw)), part("IEND", Buffer.alloc(0))]));
}
const GRAY = tile(() => [130, 130, 130, 51]);
const EMPTY = tile(() => [0, 0, 0, 0]);

it("reads their colors as even steps of half a dBZ from 10 to 60, and tells unseen from dry", () => {
  const dbz = (...c: [number, number, number, number]) => dbzOfLevel(levelOfColor(...c));
  expect([dbz(0, 250, 250, 0), dbz(0, 250, 250, 51), dbz(0, 250, 250, 102), dbz(0, 250, 125, 153), dbz(0, 250, 0, 204), dbz(250, 250, 0, 204), dbz(250, 100, 0, 204), dbz(250, 0, 0, 204)]).toEqual([10, 15, 20, 25, 30, 40, 50, 60]);
  expect([levelOfColor(130, 130, 130, 51), levelOfColor(0, 0, 0, 0), levelOfColor(9, 9, 9, 255)]).toEqual([CLEAR, UNSEEN, UNSEEN]);
});

it("takes the newest that isn't empty, and gives up when nothing new comes", async () => {
  const asked: string[] = [];
  const get = (ready: number) => async (url: string) => {
    asked.push(url);
    return Date.parse(new URL(url).searchParams.get("time")!) <= ready ? GRAY : EMPTY;
  };
  const now = T + 13 * 60_000;
  expect(Math.max(...(await ITALY.list(now, now - 3_600_000, get(T - 300_000))))).toBe(T - 300_000);
  expect(asked).toHaveLength(2);
  await expect(ITALY.list(now, now - 3_600_000, get(0))).rejects.toThrow("nothing new");
});

it("makes no picture of a time that isn't ready, or with a tile missing", async () => {
  const px = () => new Uint8Array(IT_WIDTH * IT_HEIGHT);
  await expect(ITALY.read(T, px(), async () => EMPTY)).rejects.toThrow("no picture");
  let n = 0;
  await expect(ITALY.read(T, px(), async () => (n++ === 5 ? Promise.reject(new Error("gone")) : GRAY))).rejects.toThrow("gone");
});

it("knows which side of the line a place is on", () => {
  for (const [lat, lon] of [[41.9, 12.5], [45.46, 9.19], [40.85, 14.27], [38.1, 13.4], [39.2, 9.1], [46.5, 11.35]] as const) expect(inItaly(lat, lon), `${lat} ${lon}`).toBe(true);
  // Nice, Ajaccio, Zürich, Innsbruck, Ljubljana, Split, Malta, Tirana, Tunis.
  for (const [lat, lon] of [[43.7, 7.27], [41.93, 8.74], [47.37, 8.54], [47.27, 11.4], [46.05, 14.5], [43.5, 16.44], [35.9, 14.5], [41.33, 19.82], [36.8, 10.18]] as const) expect(inItaly(lat, lon), `${lat} ${lon}`).toBe(false);
  expect([touchesItaly([12, 41, 13, 42]), allInItaly([12, 41, 13, 42]), touchesItaly([-10, 35, 30, 60]), allInItaly([-10, 35, 30, 60]), touchesItaly([2, 48, 3, 49])]).toEqual([true, true, true, false, false]);
});

it("draws each place in one of the two pictures, never in both", async () => {
  const flat = async (level: number, side: "italy" | "rest") => {
    const picture = await pictureOf(ITALY, new Uint8Array(IT_WIDTH * IT_HEIGHT).fill(level), null);
    // Milan, the Alps and Nice.
    return decodePng((await tileOf(picture, 6, 33, 22, side))!).rgba;
  };
  const [own, rest] = [await flat(levelOf(30), "italy"), await flat(levelOf(30), "rest")];
  let [both, neither, italys] = [0, 0, 0];
  for (let i = 3; i < own.length; i += 4) {
    if (own[i] === 255 && rest[i] === 255) both++;
    if (own[i] !== 255 && rest[i] !== 255) neither++;
    if (own[i] === 255) italys++;
  }
  expect([both, neither]).toEqual([0, 0]);
  expect(italys).toBeGreaterThan(20_000);
  // The words take what the other one draws for unseen, not for dry.
  const marks = liftStripes(new Uint8ClampedArray(own));
  expect(marks.reduce((n, v) => n + +(v === 1), 0)).toBe(512 * 512 - italys);
  const [x, y] = toItaly(41.9, 12.5);
  expect(x! > 0 && x! < IT_WIDTH && y! > 0 && y! < IT_HEIGHT).toBe(true);
});
