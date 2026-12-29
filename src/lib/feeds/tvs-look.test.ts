import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as look from "#tvs-look";
import type { StormCell, StormCellsResponse } from "./storm-cells";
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
  expect(Object.keys(browser)).toEqual(expect.arrayContaining(Object.keys(server)));
  const { imports } = JSON.parse(readFileSync(path.resolve(import.meta.dirname, "../../../package.json"), "utf8")) as { imports: Record<string, unknown> };
  expect(imports["#tvs-look"]).toEqual({ browser: "./src/lib/feeds/tvs-look.browser.ts", default: "./src/lib/feeds/tvs-look.ts" });
  expect(readFileSync(path.join(import.meta.dirname, "tvs-look.browser.ts"), "utf8")).not.toMatch(/server\/|probsevere\//);
});

describe("on our server", () => {
  const list = (all = cells): StormCellsResponse => ({ cells: all, updated: "2031-05-04T00:00:00.000Z" });
  const settled = () => new Promise((r) => setTimeout(r));
  const known = (ids: string[]) => judge.mockResolvedValue(new Set(ids));

  it("gives the list out without waiting for the rule, and says it from the next answer on", async () => {
    let answered: (ids: ReadonlySet<string>) => void = () => {};
    judge.mockReturnValue(new Promise((r) => (answered = r)));
    const made = list(await server.withLook(cells));
    await settled();
    expect(judge).toHaveBeenCalledWith(cells);
    expect(server.looked(made)).toBe(made);
    answered(new Set(["TLX-A3", "TLX-B1"]));
    await settled();
    const next = server.looked(made);
    // An ETVS never is.
    expect(small(next.cells)).toEqual(["TLX-A3"]);
    expect(next.cells.map((c) => ({ ...c, small: undefined }))).toEqual(cells);
    // The same object as long as nothing changes: it's compressed once for everybody.
    expect(server.looked(made)).toBe(next);
  });

  it("keeps a storm's word until the next one is there, for three minutes at most, and has a new one large", async () => {
    known(["TLX-A3"]);
    await server.withLook(cells);
    await settled();
    judge.mockReturnValue(new Promise(() => {}));
    const newer = list([...(await server.withLook(cells)), { ...cells[0]!, id: "TLX-N1" }]);
    expect(small(server.looked(newer).cells)).toEqual(["TLX-A3"]);
    vi.useFakeTimers({ now: Date.now() + 3 * 60_000 + 1_000, toFake: ["Date"] });
    expect(server.looked(newer)).toBe(newer);
    vi.useRealTimers();
  });

  it("doesn't give one storm's word to another that the radar calls the same", async () => {
    known(["TLX-A3"]);
    await server.withLook(cells);
    await settled();
    judge.mockReturnValue(new Promise(() => {}));
    const at = (lat: number) => small(server.looked(list([{ ...cells[0]!, lat }])).cells);
    await server.withLook(cells);
    expect(at(35.05)).toEqual(["TLX-A3"]);
    expect(at(37.7)).toEqual([]);
  });

  it("has every triangle large once the rule says so or can't be asked", async () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const then of [() => known([]), () => judge.mockRejectedValue(new Error("no"))]) {
      known(["TLX-A3"]);
      await server.withLook(cells);
      await settled();
      expect(small(server.looked(list()).cells)).toEqual(["TLX-A3"]);
      then();
      await server.withLook(cells);
      await settled();
      expect(small(server.looked(list()).cells)).toEqual([]);
    }
    said.mockRestore();
  });

  it("asks nobody on Vercel, which remembers nothing", async () => {
    vi.stubEnv("VERCEL", "1");
    expect(await server.withLook(cells)).toBe(cells);
    await settled();
    expect(judge).not.toHaveBeenCalled();
  });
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
