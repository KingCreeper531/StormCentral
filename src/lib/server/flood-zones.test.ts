import { crc32, deflateSync, gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MASK_SIZE, unpackZones, ZONE } from "../flood-zones/mask";
import { floodZones, savedFloodZones } from "./flood-zones";

/** A picture of one color, as FEMA sends it. */
function png(size: number, color: readonly [number, number, number, number]) {
  const chunk = (type: string, data: Uint8Array) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8);
  const line = Buffer.concat([Buffer.of(0), ...Array.from({ length: size }, () => Buffer.from(color))]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(Buffer.concat(Array(size).fill(line)))), chunk("IEND", Buffer.alloc(0))]);
}
const HIGH = png(MASK_SIZE, [255, 0, 0, 255]);
const DAY = 86_400_000;

let clock = Date.UTC(2026, 0, 1);
const upstream = (answer: () => Response) => {
  const fetched = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => answer());
  vi.stubGlobal("fetch", fetched);
  return fetched;
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: (clock += 400 * DAY) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("floodZones", () => {
  it("asks FEMA once for everyone, says who's asking, and keeps the answer for 30 days", async () => {
    const fetched = upstream(() => new Response(HIGH));
    const [a, b] = await Promise.all([floodZones(2046, 3381), floodZones(2046, 3381)]);
    expect(a).toBe(b);
    expect(unpackZones(gunzipSync(a.body)).every((z) => z === ZONE.high)).toBe(true);
    expect(a.keepMs).toBe(30 * DAY);
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(new Headers(fetched.mock.calls[0]![1]!.headers).get("user-agent")).toMatch(/^StormCentral/);
    vi.setSystemTime(clock + 29 * DAY);
    expect(savedFloodZones(2046, 3381)?.keepMs).toBe(DAY);
    await floodZones(2046, 3381);
    expect(fetched).toHaveBeenCalledTimes(1);
  });

  it("hands out the older copy while FEMA is down, for a short time only", async () => {
    upstream(() => new Response(HIGH));
    await floodZones(2047, 3381);
    vi.setSystemTime(clock + 31 * DAY);
    expect(savedFloodZones(2047, 3381)).toBeNull();
    upstream(() => new Response("upstream connect error", { status: 503 }));
    const old = await floodZones(2047, 3381);
    expect(unpackZones(gunzipSync(old.body))[0]).toBe(ZONE.high);
    expect(old.keepMs).toBeLessThanOrEqual(10 * 60_000);
  });

  it("keeps nothing of a failure, also one that FEMA sends with status 200", async () => {
    upstream(() => Response.json({ error: { code: 500 } }));
    await expect(floodZones(2048, 3381)).rejects.toThrow();
    expect(savedFloodZones(2048, 3381)).toBeNull();
    upstream(() => new Response(HIGH));
    expect((await floodZones(2048, 3381)).keepMs).toBe(30 * DAY);
  });
});
