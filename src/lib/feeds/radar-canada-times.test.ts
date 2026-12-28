import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { INTL_RADARS, nextFrameIn } from "../radar/intl";
import { intlTimesFeed } from "./radar";

const upstream = vi.hoisted(() => ({ asked: 0, newest: "" }));
vi.mock("./upstream", async (original) => ({
  ...(await original<object>()),
  upstreamText: async () => {
    upstream.asked++;
    return `<Dimension name="time" units="ISO8601">2026-12-28T06:00:00Z/${upstream.newest}/PT6M</Dimension>`;
  },
}));
beforeEach(() => void vi.useFakeTimers({ now: Date.parse("2026-12-28T09:10:00Z") }));
afterEach(() => void vi.useRealTimers());

const MIN = 60_000;
const { stepMin, soonestMin } = INTL_RADARS.eccc;

it("Canada's list isn't asked for before its next picture can be there, and then every half minute until it is", async () => {
  const ask = () => intlTimesFeed.load(new URLSearchParams("src=eccc&minutes=60")) as Promise<{ src: "eccc"; times: string[] }>;
  const keep = (data: unknown) => (intlTimesFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(new URLSearchParams(), data);
  upstream.newest = "2026-12-28T09:06:00Z";
  const first = await ask();
  expect([first.times.at(-1), upstream.asked]).toEqual(["2026-12-28T09:06:00.000Z", 1]);
  const due = Date.parse(upstream.newest) + (stepMin + soonestMin!) * MIN;
  // Nobody keeps it past that moment: not we, not the CDN, not the browser.
  expect(Date.now() + keep(first) * 1000).toBeLessThanOrEqual(due + 1000);
  vi.setSystemTime(due - 1000);
  expect(keep(await ask())).toBe(10);
  expect(upstream.asked).toBe(1);
  vi.setSystemTime(due + 1000);
  await ask();
  expect(upstream.asked).toBe(2);
  // There now: whoever asks half a minute later has it.
  upstream.newest = "2026-12-28T09:12:00Z";
  vi.setSystemTime(due + 32_000);
  expect((await ask()).times.at(-1)).toBe("2026-12-28T09:12:00.000Z");
  expect(upstream.asked).toBe(3);
});

it("a source that stops is asked every two minutes, and one whose delay nobody has measured as before", () => {
  const newest = "2026-12-28T09:06:00Z";
  const at = (min: number) => nextFrameIn("eccc", newest, Date.parse(newest) + min * MIN);
  expect(at(stepMin + soonestMin! + 1)).toEqual({ due: 0, every: 30_000 });
  expect(at(60)).toEqual({ due: 0, every: 120_000 });
  expect(nextFrameIn("knmi", newest, Date.now())).toBeNull();
  expect(nextFrameIn("eccc", undefined, Date.now())).toBeNull();
});

it("when Canada has nothing new for an hour, a thousand open pages are one question every two minutes", async () => {
  const start = Date.parse("2026-12-28T14:10:00Z");
  vi.setSystemTime(start);
  upstream.newest = "2026-12-28T14:06:00Z";
  const params = () => new URLSearchParams("src=eccc&minutes=60");
  await intlTimesFeed.load(params());
  vi.setSystemTime(start + 20 * MIN);
  upstream.asked = 0;
  for (let s = 0; s < 3600; s += 5) {
    vi.setSystemTime(start + 20 * MIN + s * 1000);
    await Promise.all(Array.from({ length: 20 }, () => intlTimesFeed.load(params())));
  }
  expect(upstream.asked).toBeLessThanOrEqual(31);
  const keep = (intlTimesFeed.maxAge as (p: URLSearchParams, d: unknown) => number)(params(), { src: "eccc", times: [upstream.newest] });
  expect(keep).toBe(60);
});
