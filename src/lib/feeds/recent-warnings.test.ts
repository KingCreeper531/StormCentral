import { expect, it } from "vitest";
import { recentWarnings, recentWarningsFeed } from "./recent-warnings";
import { setUpstreamTransport } from "./upstream";

const NOW = Date.parse("2026-12-24T10:00:00Z");
const w = (phenomena: string, eventid: number, issue: string, expire: string, o: object = {}) => ({ phenomena, significance: "W", eventid, wfo: "JAX", issue, expire, name: phenomena === "TO" ? "Tornado Warning" : "Warning", ...o });
const read = (...sbws: object[]) => recentWarnings({ sbws }, NOW).map((x) => `${x.key.kind} ${x.key.number}`);

it("lists what ended in the last 7 days, the newest first", () => {
  expect(
    read(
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

it("gives a warning of New Year's Eve its own year", () => {
  const [x] = recentWarnings({ sbws: [w("TO", 301, "2026-12-31T23:50Z", "2027-01-01T00:30Z")] }, Date.parse("2027-01-02T00:00:00Z"));
  expect(x!.key).toEqual({ wfo: "JAX", kind: "TO", number: 301, year: 2026 });
});

it("never takes a broken answer for none", async () => {
  for (const bad of [null, {}, { sbws: "busy" }]) expect(() => recentWarnings(bad, NOW)).toThrow("something else");
  setUpstreamTransport(async () => ({ error: "busy" }));
  await expect(recentWarningsFeed.load(new URLSearchParams("lat=31.5&lon=-83"))).rejects.toThrow("something else");
  await expect(recentWarningsFeed.load(new URLSearchParams("lat=x"))).rejects.toMatchObject({ status: 400 });
});

it("says where the National Weather Service doesn't warn", async () => {
  setUpstreamTransport(async () => ({ sbws: [] }));
  const covered = async (lat: number, lon: number) => (await recentWarningsFeed.load(new URLSearchParams(`lat=${lat}&lon=${lon}`))).covered;
  expect([await covered(35.22, -97.44), await covered(18.4, -66.1), await covered(48.1, 0.2), await covered(43.7, -79.4)]).toEqual([true, true, false, false]);
});
