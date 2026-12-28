import { describe, expect, it } from "vitest";
import { nameOf, SmnPictures } from "./ask";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 28, 19, 17);
const png = () => new Uint8Array(200).fill(1).map((v, i) => [0x89, 0x50, 0x4e, 0x47][i] ?? v);
const REFUSED = "<!DOCTYPE html><html><title>Error</title>This page can't be displayed.</html>";
const [CATE, CANC] = ["CATE_CMAX_REFL_220_N005", "CANC_PPIX_REFL_450_P003"];

/** SMN's server, made up: what it lists, and whether it refuses. */
function server(list: string[]) {
  const s = { list, refuse: false, asked: [] as { url: string; name: string }[] };
  const get = (async (url: string, init: RequestInit) => {
    s.asked.push({ url, name: new Headers(init.headers).get("user-agent")! });
    return new Response(s.refuse ? REFUSED : url.includes("RDA_repository") ? JSON.stringify(s.list) : png());
  }) as unknown as typeof fetch;
  return { s, get };
}
/** Ticks every 5 seconds, with somebody looking. */
async function run(p: SmnPictures, from: number, minutes: number, looking = true) {
  for (let t = from; t < from + minutes * MIN; t += 5_000) {
    if (looking) p.look(t);
    await p.tick(t);
  }
}

it("reads the time out of a file's name", () => {
  expect(nameOf("CATE_CMAX_REFL_220_N005_20261228_190415.gif")).toEqual({ kind: CATE, at: Date.UTC(2026, 11, 28, 19, 4, 15) });
  expect(["x.gif", "CATE_CMAX_REFL_220_N005_20261228_190415.html", "../CATE_CMAX_REFL_220_N005_20261228_190415.gif"].map(nameOf)).toEqual([null, null, null]);
});

describe("asking SMN's server", () => {
  const list = ["CATE_CMAX_REFL_220_N005_20261228_185600.gif", "CATE_CMAX_REFL_220_N005_20261228_190415.gif", "CANC_PPIX_REFL_450_P003_20261207_200000.gif", "TUCS_PPIX_REFL_XXX_PXXX_20261228_191203.gif"];
  it("takes each radar's newest scan once, under our own name, and knows since when one is silent", async () => {
    const { s, get } = server(list);
    const p = new SmnPictures([CATE, CANC], get);
    await run(p, T0, 4);
    expect(s.asked.map((a) => a.url.split("/").at(-1))).toEqual(["RDA_repository.php?dir=ecos&type=json", list[1]]);
    expect(new Set(s.asked.map((a) => a.name))).toEqual(new Set(["StormCentral radar"]));
    expect(p.held.get(CATE)!.scans.map((x) => x.at)).toEqual([Date.UTC(2026, 11, 28, 19, 4, 15)]);
    expect(p.held.get(CANC)).toEqual({ listed: Date.UTC(2026, 11, 7, 20), scans: [] });
    // An hour without a new scan: only the list, every five minutes.
    await run(p, T0 + 4 * MIN, 60);
    expect(s.asked.filter((a) => !a.url.includes("RDA_repository"))).toHaveLength(1);
    expect(s.asked.length).toBeLessThanOrEqual(15);
  });
  it("asks for nothing while nobody looks", async () => {
    const { s, get } = server(list);
    await run(new SmnPictures([CATE], get), T0, 30, false);
    expect(s.asked).toEqual([]);
  });
  it("stays away for an hour after a refusal, and for a day after three", async () => {
    const { s, get } = server(list);
    s.refuse = true;
    const p = new SmnPictures([CATE], get);
    await run(p, T0, 59);
    expect(s.asked).toHaveLength(1);
    expect(p.away(T0 + 59 * MIN)).toBe(true);
    await run(p, T0 + 59 * MIN, 10 * 60);
    expect(s.asked).toHaveLength(3);
    s.refuse = false;
    await run(p, T0 + 26.5 * 60 * MIN, 5);
    expect(s.asked.length).toBeGreaterThan(3);
    expect(p.away(T0 + 26.6 * 60 * MIN)).toBe(false);
  });
  it("a page in place of a picture is a refusal too: it's never kept as one", async () => {
    const { s, get } = server(list);
    const p = new SmnPictures([CATE], get);
    p.look(T0);
    expect(await p.tick(T0)).toBe("list");
    s.refuse = true;
    expect(await p.tick(T0 + 30_000)).toBe("refused");
    expect(p.held.get(CATE)!.scans).toEqual([]);
  });
});
