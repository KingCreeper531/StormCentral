import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { recentWarnings, recentWarningsFeed } from "./recent-warnings";
import { stormHistoryFeed } from "./storm-history";
import { setUpstreamTransport } from "./upstream";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const w = (phenomena: string, eventid: number, issue: string, expire: string, o: object = {}) => ({ phenomena, significance: "W", eventid, wfo: "JAX", issue, expire, name: phenomena === "TO" ? "Tornado Warning" : "Warning", ...o });
const read = async (...sbws: object[]) => (await recentWarnings({ sbws }, NOW)).map((x) => `${x.key.kind} ${x.key.number}`);

/** Real ends by the warning's number; the others end as listed. */
const ends: Record<string, string> = {};
afterEach(() => vi.unstubAllGlobals());

beforeEach(() => {
  for (const k of Object.keys(ends)) delete ends[k];
  setUpstreamTransport(async (url) => {
    const n = new URL(url).searchParams.get("etn")!;
    if (!ends[n]) throw new Error("down");
    return { event_exists: true, utc_expire: ends[n] };
  });
});

it("lists what ended in the last 7 days, the newest first", async () => {
  ends[66] = "2026-12-24T09:59:00Z";
  expect(
    await read(
      w("SV", 1, "2026-12-17T08:30Z", "2026-12-17T09:30Z"),
      w("SV", 2, "2026-12-17T09:30Z", "2026-12-17T10:15Z"),
      w("TO", 12, "2026-12-23T16:53Z", "2026-12-23T17:13Z"),
      w("TO", 12, "2026-12-23T16:53Z", "2026-12-23T17:13Z"),
      w("FF", 66, "2026-12-24T05:43Z", "2026-12-24T09:59Z"),
      // Still in effect: the page's warnings have it, not this list.
      w("FF", 67, "2026-12-24T09:43Z", "2026-12-24T12:00Z"),
      w("FA", 391, "2026-12-23T17:03Z", "2026-12-23T20:00Z"),
      w("TO", 5, "2026-12-23T15:00Z", "2026-12-23T20:00Z", { significance: "A" }),
    ),
  ).toEqual(["FF 66", "TO 12", "SV 2"]);
});

it("leaves out a flash flood warning that was extended and is still in effect", async () => {
  // SHV 34 of December 11, 2021, a minute before its real end and at it.
  ends[34] = "2021-12-11T07:00:00Z";
  const raw = { sbws: [w("FF", 34, "2021-12-11T03:08Z", "2021-12-11T06:15Z", { wfo: "SHV" })] };
  expect(await recentWarnings(raw, Date.parse("2021-12-11T06:59:00Z"))).toEqual([]);
  expect(await recentWarnings(raw, Date.parse("2021-12-11T07:00:01Z"))).toMatchObject([{ ended: "2021-12-11T07:00:00.000Z" }]);
});

it("doesn't guess when the real end can't be had", async () => {
  await expect(read(w("FF", 70, "2026-12-24T05:00Z", "2026-12-24T09:00Z"))).rejects.toThrow("down");
  // Days ago it doesn't matter any more, and no other kind is ever extended.
  expect(await read(w("FF", 71, "2026-12-20T05:00Z", "2026-12-20T09:00Z"), w("SV", 72, "2026-12-24T08:00Z", "2026-12-24T09:00Z"))).toEqual(["SV 72", "FF 71"]);
});

it("gives an extended warning's real end in the storm history too, or the listed one", async () => {
  // What the radar saw in each storm is asked for as text, past the transport.
  const asked = vi.fn(async () => new Response(""));
  vi.stubGlobal("fetch", asked);
  let up = true;
  setUpstreamTransport(async (url) => {
    if (url.includes("sbw_by_point")) return { sbws: [w("FF", 34, "2021-12-11T03:08Z", "2021-12-11T06:15Z", { wfo: up ? "SHV" : "SHX" })] };
    if (url.includes("vtec_event") && up) return { utc_expire: "2021-12-11T07:00:00Z" };
    throw new Error("down");
  });
  const end = async (lat: string) => (await stormHistoryFeed.load(new URLSearchParams(`lat=${lat}&lon=-94&date=2021-12-10`))).warnings[0]!.expires;
  expect(await end("32.5")).toBe("2021-12-11T07:00:00.000Z");
  up = false;
  expect(await end("32.6")).toBe("2021-12-11T06:15:00.000Z");
  expect(asked).toHaveBeenCalled();
});

it("gives a warning of New Year's Eve its own year", async () => {
  const [x] = await recentWarnings({ sbws: [w("TO", 301, "2026-12-31T23:50Z", "2027-01-01T00:30Z")] }, Date.parse("2027-01-02T00:00:00Z"));
  expect(x!.key).toEqual({ wfo: "JAX", kind: "TO", number: 301, year: 2026 });
});

it("never takes a broken answer for none", async () => {
  for (const bad of [null, {}, { sbws: "busy" }]) await expect(recentWarnings(bad, NOW)).rejects.toThrow("something else");
  setUpstreamTransport(async () => ({ error: "busy" }));
  await expect(recentWarningsFeed.load(new URLSearchParams("lat=31.5&lon=-83"))).rejects.toThrow("something else");
  await expect(recentWarningsFeed.load(new URLSearchParams("lat=x"))).rejects.toMatchObject({ status: 400 });
});

it("says where the National Weather Service most likely doesn't warn", async () => {
  setUpstreamTransport(async () => ({ sbws: [] }));
  const covered = async (lat: number, lon: number) => (await recentWarningsFeed.load(new URLSearchParams(`lat=${lat}&lon=${lon}`))).covered;
  expect([await covered(35.22, -97.44), await covered(18.4, -66.1), await covered(48.1, 0.2), await covered(43.7, -79.4)]).toEqual([true, true, false, false]);
});
