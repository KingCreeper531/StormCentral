import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as look from "#tvs-look";
import type { StormCell } from "./storm-cells";
import * as server from "./tvs-look";
import * as browser from "./tvs-look.browser";

const judge = vi.hoisted(() => vi.fn());
vi.mock("../server/tvs-judge", () => ({ judge }));
const here = { lat: 35, lon: -97 };
const cells = [{ id: "TLX-A3", tvs: "TVS", ...here }, { id: "TLX-B1", tvs: "ETVS", ...here }, { id: "TLX-C1", tvs: null, ...here }] as StormCell[];
const small = (all: StormCell[]) => all.filter((c) => c.small).map((c) => c.id);
let asked: string[] = [];
const answer = (body: unknown, status = 200) => vi.stubGlobal("fetch", async (url: string) => (asked.push(url), Response.json(body, { status })));

beforeEach(() => {
  asked = [];
  judge.mockReset();
  for (const name of ["VERCEL", "ON_DEMAND"]) vi.stubEnv(name, "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("is what our server has, and an app has its own", () => {
  expect(look.withLook).toBe(server.withLook);
  const { imports } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../package.json"), "utf8")) as { imports: Record<string, unknown> };
  expect(imports["#tvs-look"]).toEqual({ browser: "./src/lib/feeds/tvs-look.browser.ts", default: "./src/lib/feeds/tvs-look.ts" });
  expect(readFileSync(path.join(import.meta.dirname, "tvs-look.browser.ts"), "utf8")).not.toMatch(/server\/|probsevere\//);
});

it("asks the rule on our server, and never keeps the list back", async () => {
  judge.mockResolvedValue([]);
  expect(await server.withLook(cells)).toEqual([]);
  const said = vi.spyOn(console, "error").mockImplementation(() => {});
  judge.mockRejectedValue(new Error("no"));
  expect(await server.withLook(cells)).toBe(cells);
  said.mockRestore();
});

it("has every triangle large on Vercel, which remembers nothing", async () => {
  vi.stubEnv("VERCEL", "1");
  expect(await server.withLook(cells)).toBe(cells);
  expect(judge).not.toHaveBeenCalled();
});

it("asks our server from the Windows and the Android app, and only with a TVS", async () => {
  vi.stubEnv("ON_DEMAND", "1");
  answer({ small: [["TLX-A3", 35.1, -97], ["TLX-B1", 35, -97], ["FWS-X1", 35, -97]], updated: new Date().toISOString() });
  // An ETVS never is, whatever anybody says.
  for (const ask of [server.withLook, browser.withLook]) expect(small(await ask(cells))).toEqual(["TLX-A3"]);
  expect(asked).toEqual(Array(2).fill("https://app.stormcentralwx.com/api/storm-cells?small"));
  expect(await browser.withLook(cells.slice(1))).toEqual(cells.slice(1));
  expect(asked).toHaveLength(2);
  expect(judge).not.toHaveBeenCalled();
});

it.each<[string, unknown, number?]>([
  ["fails", {}, 500],
  ["doesn't know the question yet", { cells: [{ id: "TLX-A3" }], updated: new Date().toISOString() }],
  ["has an old list", { small: [["TLX-A3", 35, -97]], updated: new Date(Date.now() - 6 * 60_000).toISOString() }],
  ["doesn't say how old it is", { small: [["TLX-A3", 35, -97]] }],
  ["says nothing", null],
  ["means another storm of that name", { small: [["TLX-A3", 37, -97]], updated: new Date().toISOString() }, 200],
  ["gives no places", { small: ["TLX-A3"], updated: new Date().toISOString() }],
])("has every triangle large in an app when our server %s", async (_, body, status) => {
  answer(body, status);
  expect(await browser.withLook(cells)).toEqual(cells);
});

it("doesn't wait long for our server", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  const got = browser.withLook(cells);
  await vi.advanceTimersByTimeAsync(3_000);
  expect(await got).toBe(cells);
  vi.useRealTimers();
});
