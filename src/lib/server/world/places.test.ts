import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Nobody is asked from here.
vi.mock("./helper", () => ({ keptHelper: () => ({ ask: () => new Promise(() => {}), stop() {} }) }));
import { readCap } from "../../world/cap";
import { readMalaysia } from "../../world/plain";
import { sourceOf } from "../../world/sources";
import { placeNow } from "./answer";
import { countriesOf } from "./country-at";
import { put } from "./keep";

/** Towns on coasts, islands and borders, where outlines go wrong and gales are warned of most. */
const TOWNS: Record<string, [string, number, number][]> = {
  NO: [["Røst", 67.52, 12.12], ["Værøy", 67.66, 12.69], ["Træna", 66.5, 12.1], ["Lovund", 66.37, 12.37], ["Utsira", 59.31, 4.89], ["Fedje", 60.78, 4.72], ["Bodø", 67.28, 14.4], ["Tromsø", 69.65, 18.96], ["Stavanger", 58.97, 5.73], ["Ålesund", 62.47, 6.15], ["Hammerfest", 70.66, 23.68], ["Longyearbyen", 78.22, 15.63], ["Bergen", 60.39, 5.32], ["Kristiansand", 58.15, 8.0], ["Vardø", 70.37, 31.11], ["Honningsvåg", 70.98, 25.97], ["Svolvær", 68.23, 14.57], ["Kirkenes", 69.73, 30.05]],
  DE: [["Helgoland", 54.18, 7.89], ["List", 55.02, 8.44], ["Juist", 53.68, 7.0], ["Konstanz", 47.66, 9.18], ["Borkum", 53.59, 6.67], ["Norderney", 53.71, 7.15], ["Sassnitz", 54.52, 13.64], ["Fehmarn", 54.44, 11.19], ["Hiddensee", 54.57, 13.1], ["Görlitz", 51.15, 14.99], ["Aachen", 50.78, 6.08], ["Passau", 48.57, 13.46], ["Flensburg", 54.79, 9.44], ["Lindau", 47.55, 9.69]],
  EC: [["Guayaquil", -2.19, -79.89], ["Puerto Ayora", -0.74, -90.31], ["Salinas", -2.22, -80.96], ["Esmeraldas", 0.97, -79.65], ["Tulcán", 0.81, -77.72]],
  CL: [["Punta Arenas", -53.16, -70.91], ["Puerto Williams", -54.93, -67.61], ["Valparaíso", -33.05, -71.62], ["Hanga Roa", -27.15, -109.43], ["Castro", -42.48, -73.76], ["Arica", -18.48, -70.32], ["Iquique", -20.22, -70.15]],
  MX: [["Cozumel", 20.51, -86.95], ["La Paz", 24.14, -110.31], ["Veracruz", 19.2, -96.13], ["Isla Mujeres", 21.23, -86.73], ["Tapachula", 14.9, -92.26]],
  FI: [["Helsinki", 60.17, 24.94], ["Hanko", 59.82, 22.97], ["Utö", 59.78, 21.37], ["Tornio", 65.85, 24.15]],
  // Finland's service warns for Åland.
  AX: [["Mariehamn", 60.1, 19.94]],
  IS: [["Vestmannaeyjar", 63.44, -20.27], ["Ísafjörður", 66.07, -23.13], ["Grímsey", 66.54, -18.02], ["Reykjavík", 64.15, -21.94]],
  NZ: [["Picton", -41.29, 174.01], ["Oban", -46.9, 168.13], ["Waitangi", -43.95, -176.56], ["Napier", -39.49, 176.92]],
  DZ: [["Annaba", 36.9, 7.76], ["Oran", 35.7, -0.65], ["El Kala", 36.9, 8.44]],
  CR: [["Puntarenas", 9.98, -84.83], ["Limón", 9.99, -83.03]],
  JP: [["Naha", 26.21, 127.68], ["Wakkanai", 45.41, 141.67], ["Izuhara", 34.2, 129.29], ["Nemuro", 43.33, 145.58], ["Ishigaki", 24.34, 124.16], ["Ogasawara", 27.09, 142.19], ["Ryotsu", 38.08, 138.44], ["Naze", 28.38, 129.49]],
  IE: [["Dublin", 53.35, -6.26], ["Galway", 53.274, -9.049], ["Dingle", 52.141, -10.269], ["Achill Sound", 53.93, -9.93], ["Cobh", 51.85, -8.29], ["Malin Head", 55.38, -7.37], ["Dundalk", 54.0, -6.4], ["Letterkenny", 54.95, -7.73], ["Lifford", 54.83, -7.48], ["Rosslare", 52.25, -6.34]],
  BW: [["Kasane", -17.8, 25.15], ["Gaborone", -24.65, 25.91]],
};
/** By the shores, right across a line: no outline tells for sure, and it's said that we can't. */
const BOTH = ["Konstanz", "Görlitz", "Aachen", "Passau", "Flensburg", "Lindau", "Kirkenes", "Tulcán", "Tornio", "Kasane", "El Kala", "Tapachula", "Gaborone", "Puerto Williams", "Lifford"];

it("every one of them is placed in its country, or among those it can be in", () => {
  const wrong = Object.entries(TOWNS).flatMap(([code, towns]) => towns.flatMap(([name, lat, lon]) => {
    const { home, near } = countriesOf({ lat, lon });
    return near.includes(code) && (BOTH.includes(name) ? home.includes(code) : home.join() === code) ? [] : [`${name}: ${home.join()}, not ${code}`];
  }));
  expect(wrong).toEqual([]);
  expect(Object.values(TOWNS).flat()).toHaveLength(87);
});

it("at sea it's the nearest country's, and far out nobody's", () => {
  expect(countriesOf({ lat: 66, lon: 9 }).home).toEqual(["NO"]);
  expect(countriesOf({ lat: 40, lon: -40 }).home).toEqual([]);
});

/** Norway's warning of gales, moved over a place our outlines know nothing of. */
function warnAt(lat: number, lon: number) {
  const box = `${lat - 0.5},${lon - 0.5} ${lat - 0.5},${lon + 0.5} ${lat + 0.5},${lon + 0.5} ${lat + 0.5},${lon - 0.5} ${lat - 0.5},${lon - 0.5}`;
  const xml = readFileSync(path.join(import.meta.dirname, "../../world/fixtures/no-blowing-snow.xml"), "utf8").replace(/<polygon>[^<]*/g, `<polygon>${box}`).replaceAll("2026-12-29T15:00:00", "2099-12-29T15:00:00");
  const [{ warning, exact, words }] = readCap(xml, sourceOf("no")!).warnings as [ReturnType<typeof readCap>["warnings"][number]];
  const now = Date.now();
  put("no", { source: "no", read: { readAt: now, madeAt: null, unread: 0, undrawn: 0, newestAt: now }, warnings: [warning], box: [lon - 0.5, lat - 0.5, lon + 0.5, lat + 0.5], pack: new Uint8Array(1), exact: { [warning.id]: exact }, boxes: { [warning.id]: [lon - 0.5, lat - 0.5, lon + 0.5, lat + 0.5] }, words: { [warning.id]: words } });
}

it("whoever warns for a place is heard, whatever our outlines say of it, and never beside 'we don't get this country's'", async () => {
  // Out at sea, 300 km from any land: no country at all by the outlines.
  warnAt(70, 5);
  const sea = await placeNow({ lat: 70, lon: 5 });
  expect([sea.warnings.length, sea.sources.map((s) => s.id), sea.home, sea.empty]).toEqual([1, ["no"], "unsure", false]);
  warnAt(67.66, 12.69);
  const island = await placeNow({ lat: 67.66, lon: 12.69 });
  expect([island.warnings.length, island.home, island.country, island.empty]).toEqual([1, "ours", "NO", false]);
  // Just outside of its edge: 150 m count as inside, 5 km as near.
  expect((await placeNow({ lat: 68.1613, lon: 12.69 })).warnings[0]?.near).toBeUndefined();
  expect((await placeNow({ lat: 68.205, lon: 12.69 })).warnings[0]?.near).toBe(true);
  const elsewhere = await placeNow({ lat: 60.39, lon: 5.32 });
  expect([elsewhere.warnings, elsewhere.home, elsewhere.empty]).toEqual([[], "ours", true]);
  expect((await placeNow({ lat: 48.85, lon: 2.35 })).home).toBe("without");
}, 30_000);

/** A service without shapes: whether its warnings hold here can only be said for all of the country, or not at all. */
it.each([["hk", 22.3, 114.17, "here"], ["my", 3.14, 101.69, "somewhere"], ["my", 5.98, 116.07, "somewhere"]] as const)("without shapes, %s's at %d, %d are %s", async (id, lat, lon, how) => {
  const source = sourceOf(id)!;
  const { out } = readMalaysia([JSON.parse(readFileSync(path.join(import.meta.dirname, "../../world/fixtures/my-warnings.json"), "utf8"))], source, Date.parse("2026-12-28T22:11:00Z"));
  const now = Date.now();
  const warnings = out.map((o) => ({ ...o.warning, begins: null, ends: null }));
  const before = source.compared;
  source.compared = "2026-12-28";
  try {
    const of = async (warnings: typeof out[number]["warning"][]) => {
      put(id, { source: id, read: { readAt: now, madeAt: null, unread: 0, undrawn: warnings.length, newestAt: now }, warnings, box: null, pack: new Uint8Array(), exact: {}, boxes: {}, words: {} });
      return placeNow({ lat, lon });
    };
    const got = await of(warnings);
    expect(got.home).toBe("ours");
    expect(got.empty).toBe(false);
    expect(got.warnings).toHaveLength(4);
    expect(got.warnings.every((w) => !!w.somewhere === (how === "somewhere"))).toBe(true);
    expect((await of([])).empty).toBe(true);
  } finally {
    source.compared = before;
  }
});

it("Ireland's warnings for the sea, whose outlines we don't have, are told as that, and never as one that may hold on land", async () => {
  const xml = readFileSync(path.join(import.meta.dirname, "../../world/fixtures/ie-gale-update.xml"), "utf8").replace("<expires>2026", "<expires>2099");
  const of = async (...files: string[]) => {
    const now = Date.now();
    const warnings = files.flatMap((f, i) => readCap(f.replace("<identifier>", `<identifier>${i}`), sourceOf("ie")!, (codes) => ({ geometry: null, exact: [], bad: 0, missing: codes.length > 0 })).warnings.map((w) => w.warning));
    put("ie", { source: "ie", read: { readAt: now, madeAt: null, unread: 0, undrawn: warnings.length, newestAt: now }, warnings, box: null, pack: new Uint8Array(), exact: {}, boxes: {}, words: {} });
    const got = await placeNow({ lat: 51.898, lon: -8.473 });
    expect(got.offLand).toBeUndefined();
    return [got.home, got.empty, got.sources[0]!.tells];
  };
  const south = async () => (await placeNow({ lat: 51.4, lon: -8.47 })).offLand;
  expect(await of(xml)).toEqual(["ours", false, expect.objectContaining({ is: "partial", undrawn: true, sea: true })]);
  // Forty kilometers off the coast.
  expect(await south()).toBe(true);
  // With one beside it whose number nobody knows, for land perhaps, or without any: as everywhere.
  for (const other of [xml.replaceAll("EI8", "EI9"), xml.replace("EI822", "EI04"), xml.replace(/<geocode>.*<\/geocode>/s, "")]) {
    const [, , tells] = await of(xml, other);
    expect(tells).toMatchObject({ is: "partial", undrawn: true });
    expect(tells).not.toHaveProperty("sea");
  }
});

it("whoever has gone before the turn comes isn't worked for, and the next one is", async () => {
  const gone = new AbortController();
  const left = placeNow({ lat: 40, lon: -40 }, gone.signal);
  gone.abort();
  const next = placeNow({ lat: 40, lon: -40 });
  await expect(left).rejects.toThrow();
  expect((await next).home).toBe("without");
});
