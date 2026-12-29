import { afterEach, beforeEach, expect, it, vi } from "vitest";

/** What our server says about Italy's radar. */
let italy: () => Promise<Response>;
/** And which it makes at all. */
let on: string[];
const asked: string[] = [];
let newest = "2026-12-28T22:50:00Z";
const list = () => Promise.resolve(Response.json({ times: [newest] }));
const ROME = [12.5, 41.9, 12.5, 41.9];
const MILAN = [8, 44.5, 10.5, 47.5];
const HELSINKI = [24.9, 60.2, 24.9, 60.2];

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 28, 23) });
  asked.length = 0;
  newest = "2026-12-28T22:50:00Z";
  italy = list;
  on = ["opera", "brazil", "italy"];
  vi.stubGlobal("fetch", (url: string) => (url.includes("src=on") ? Promise.resolve(Response.json({ on })) : (asked.push(url), italy())));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function start(view: number[]) {
  const intl = await import("./intl");
  const load = await import("./intl-load");
  const at = load.arrive(view);
  const drawn = (v: number[]) => intl.intlRadarsInView(v).map((r) => r.tileUrl("2026-12-28T22:50:00Z").split("/")[4]);
  return { intl, load, at, drawn };
}

it("draws Italy and the rest from two pictures, and reads a place's words from one that isn't cut", async () => {
  const { intl, at, drawn } = await start(MILAN);
  await at;
  expect([drawn(MILAN).sort(), drawn(ROME)]).toEqual([["italy", "opera.it"], ["italy"]]);
  expect([intl.INTL_RADARS.opera, intl.INTL_RADARS.italy].map((r) => r.whole!.tileUrl("2026-12-28T22:50:00Z").split("/")[4])).toEqual(["opera", "italy.all"]);
});

it("gives Europe's picture back whole when Italy's fails, and tries again after five minutes", async () => {
  const { intl, load, at, drawn } = await start(MILAN);
  await at;
  load.italyFailed();
  expect(drawn(MILAN)).toEqual(["opera"]);
  // Whoever still holds the name finds it.
  expect(intl.INTL_RADARS.italy.agency).toContain("DPC");
  intl.wantFar(MILAN);
  expect(asked).toHaveLength(1);
  vi.advanceTimersByTime(5 * 60_000);
  intl.wantFar(MILAN);
  await vi.waitFor(() => expect(drawn(MILAN)).toContain("italy"));
  italy = () => Promise.resolve(new Response(null, { status: 503 }));
  vi.advanceTimersByTime(5 * 60_000);
  intl.wantFar(MILAN);
  await vi.waitFor(() => expect(drawn(MILAN)).toEqual(["opera"]));
});

it("gives it back too when Italy's stands still", async () => {
  const { intl, at, drawn } = await start(MILAN);
  await at;
  expect(drawn(MILAN)).toContain("italy");
  vi.advanceTimersByTime(25 * 60_000);
  intl.wantFar(MILAN);
  await vi.waitFor(() => expect(drawn(MILAN)).toEqual(["opera"]));
});

it("asks for Italy only where it's in view, and doesn't wait for it elsewhere", async () => {
  italy = () => new Promise(() => {});
  const { intl, at, drawn } = await start(HELSINKI);
  await vi.advanceTimersByTimeAsync(0);
  await at;
  expect([drawn(HELSINKI), asked]).toEqual([["opera"], []]);
  intl.wantFar(ROME);
  expect(asked).toHaveLength(1);
});

it("shows Europe's after 2.5 seconds without an answer, and Italy's when it comes", async () => {
  let answer: (r: Response) => void = () => {};
  italy = () => new Promise((r) => (answer = r));
  const { intl, at, drawn } = await start(MILAN);
  await vi.advanceTimersByTimeAsync(2_400);
  expect(intl.farState()).toBe("no");
  await vi.advanceTimersByTimeAsync(200);
  await at;
  expect(drawn(MILAN)).toEqual(["opera"]);
  answer(await list());
  await vi.waitFor(() => expect(drawn(MILAN)).toContain("italy"));
});

it("isn't undone by Professional mode, which has Europe's whole", async () => {
  const { at, drawn } = await start(MILAN);
  await at;
  const { PRO_RADARS } = await import("./intl-pro");
  expect(drawn(MILAN).sort()).toEqual(["italy", "opera.it"]);
  expect(PRO_RADARS.opera.tileUrl("2026-12-28T22:50:00Z")).toContain("/own/opera/");
});

it("leaves Germany's and the Netherlands' own on the map while our server makes none, and nobody says there's one elsewhere", async () => {
  on = [];
  const { intl, at } = await start(MILAN);
  await vi.advanceTimersByTimeAsync(0);
  await at;
  const ids = (v: number[]) => intl.intlRadarsInView(v).map((r) => r.id).sort();
  expect([ids([3, 47, 12, 55]), ids([-22, 64, -22, 64]), ids([-47, -23, -47, -23]), ids(ROME), ids([139, 35, 140, 36])]).toEqual([["dwd", "knmi"], [], [], [], ["jma"]]);
  expect(asked).toEqual([]);
});

const BERLIN = [13.4, 52.5, 13.4, 52.5];
const REYKJAVIK = [-22, 64, -22, 64];
it.each([
  // (The page gives up after ten seconds: own/on.ts.)
  ["never answers", () => new Promise<Response>((_done, no) => setTimeout(() => no(new Error("timeout")), 10_000)), 2_000],
  ["is down", () => Promise.reject(new Error("away")), 0],
  ["answers with an error", () => Promise.resolve(new Response(null, { status: 503 })), 0],
])("draws Germany's when our server %s, says of no place that it has no radar, and has Europe's once it answers", async (_, away, ms) => {
  let answer: () => Promise<Response> = away;
  vi.stubGlobal("fetch", (url: string) => (url.includes("src=on") ? answer() : italy()));
  const { intl, at } = await start(BERLIN);
  await vi.advanceTimersByTimeAsync(ms);
  await at;
  const ids = (v: number[]) => intl.intlRadarsInView(v).map((r) => r.id);
  expect([ids(BERLIN), intl.farUnknown(BERLIN)]).toEqual([["dwd"], false]);
  expect([ids(REYKJAVIK), intl.farUnknown(REYKJAVIK)]).toEqual([[], true]);
  const { noRadarSees } = await import("./unseen");
  expect(noRadarSees({ lat: 64, lon: -22 }, true)).toBe(false);
  answer = () => Promise.resolve(Response.json({ on: ["opera"] }));
  await vi.advanceTimersByTimeAsync(30_000);
  expect([ids(BERLIN), ids(REYKJAVIK), intl.farUnknown(REYKJAVIK)]).toEqual([["opera"], ["opera"], false]);
});

it("doesn't ask in vain while the program rests, and never takes it for a country without radar", async () => {
  let resting = true;
  let times = 0;
  vi.stubGlobal("fetch", async () => (times++, Response.json(resting ? { resting: true } : { on: ["opera"] })));
  const { intl, at } = await start(BERLIN);
  await at;
  const ids = (v: number[]) => intl.intlRadarsInView(v).map((r) => r.id);
  expect([ids(BERLIN), ids(REYKJAVIK), intl.farUnknown(REYKJAVIK)]).toEqual([["dwd"], [], true]);
  await vi.advanceTimersByTimeAsync(9 * 60_000);
  expect(times).toBe(1);
  resting = false;
  await vi.advanceTimersByTimeAsync(2 * 60_000);
  expect([times, ids(BERLIN), ids(REYKJAVIK)]).toEqual([2, ["opera"], ["opera"]]);
});
