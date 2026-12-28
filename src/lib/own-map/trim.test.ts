import { createExpression, featureFilter, latest } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { basemapOps, DEFAULT_MAP_STYLE, earlyStreetNames, placeNamesOfOurOwn, type BaseLayer } from "../map/style";
import { pointAt, pointOf, readTile, writeTile, type Feature, type Kind, type Props } from "./mvt";
import { shapeOf } from "./shapes";
import { GREENS, OWN_LOOKS, ownStyle, PLATES } from "./style";
import { isFree, numberOf, trimHouses, trimTile } from "./trim";

const shape = Uint8Array.of(9, 50, 34);
const feature = (type: Kind, props: Props): Feature => ({ type, props, shape });
const NAMES = { name: "München", "name:en": "Munich", "name:es": "Múnich", "name:de": "München" };

/** One of everything a tile of the world can have, as far as the style or the trimming tells it apart. */
const EVERYTHING: Record<string, Feature[]> = {
  water: [1, 2, 3].flatMap((t) => ["ocean", "sea", "lake", "river", "canal", "stream", "drain", "ditch", "water", "fountain", "swimming_pool"].flatMap((kind) => [feature(t as Kind, { kind, ...NAMES }), feature(t as Kind, { kind })])),
  boundaries: [2, 4, 6, 8].map((kind_detail) => feature(2, { kind: "x", kind_detail })),
  landuse: [...GREENS, "residential", "farmland", "industrial", "military"].map((kind) => feature(3, { kind, sort_rank: 189 })),
  roads: [
    ...["motorway", "motorway_link"].map((d) => ["highway", d]),
    ...["trunk", "primary", "secondary", "tertiary", "trunk_link", "secondary_link"].map((d) => ["major_road", d]),
    ...["residential", "unclassified", "service"].map((d) => ["minor_road", d]),
    ...["footway", "sidewalk", "track"].map((d) => ["path", d]),
    ["rail", "rail"], ["aeroway", "runway"], ["aeroway", "taxiway"], ["ferry", ""],
  ].flatMap(([kind, kind_detail]) =>
    ([{}, { is_tunnel: true }, { service: "yard" }, { shield_text: "35", network: "US:I" }, { shield_text: "9", network: "US:OK" }, { shield_text: "611", network: "US:FL:Pinellas" }] as Props[]).map((more) => feature(2, { kind: kind!, kind_detail: kind_detail!, name: "Main Street", ...(kind_detail!.endsWith("_link") && { is_link: true }), ...more })),
  ),
  places: [["country", "country"], ["region", "state"], ["locality", "city"], ["locality", "town"], ["locality", "village"], ["neighbourhood", "suburb"], ["macrohood", "quarter"]].flatMap(([kind, kind_detail]) =>
    [2, 5, 7, 8, 10].flatMap((min_zoom) => [1, 4, 6, 9, 12].flatMap((population_rank) => ([{}, { capital: "6" }] as Props[]).map((more) => feature(1, { kind: kind!, kind_detail: kind_detail!, min_zoom, population_rank, population: 5, wikidata: "Q1", ...NAMES, ...more })))),
  ),
  pois: ["park", "hospital", "university", "aerodrome", "peak", "restaurant", "bench"].flatMap((kind) => ([{}, { iata: "OKC" }] as Props[]).map((more) => feature(1, { kind, min_zoom: 14, ...NAMES, ...more }))).concat(["national_park", "military", "camp_site"].map((kind, i) => feature(1, { kind, min_zoom: 8 + 2 * i, ...NAMES }))),
  earth: [feature(3, { kind: "earth" })],
};
const raw = writeTile(Object.entries(EVERYTHING).map(([name, features]) => ({ name, extent: 4096, features })));
const TYPES = ["", "Point", "LineString", "Polygon"];

const style = (lang: "en" | "es") => ownStyle({ look: "dark", lang, origin: "https://x.example" }).layers as unknown as BaseLayer[];
/** Everything the app draws from the map's tiles: its style with the default settings, and the names it adds. */
function drawn(lang: "en" | "es"): BaseLayer[] {
  const own = style(lang);
  const ctx = { dark: true, satellite: false };
  const more = [placeNamesOfOurOwn(own, DEFAULT_MAP_STYLE, ctx, ["F"]), earlyStreetNames(own, DEFAULT_MAP_STYLE, ctx)].flatMap((l) => (l?.layers ?? []) as unknown as BaseLayer[]);
  expect(more.length).toBeGreaterThan(3);
  return [...own, ...more].filter((l) => l["source-layer"] && l.source === "protomaps");
}
/** What a layer draws of a tile at a zoom of the map: how many, and what is written there. */
function picture(layer: BaseLayer, tile: Uint8Array, zoom: number): string[] {
  const { filter } = featureFilter(layer.filter as never, "filter");
  const field = layer.layout?.["text-field"];
  const text = field ? createExpression(field, latest.layout_symbol["text-field"] as never) : null;
  const out: string[] = [];
  for (const l of readTile(tile, (n) => n === layer["source-layer"]))
    for (const f of l.features) {
      const as = { type: f.type, properties: f.props };
      if (!filter({ zoom } as never, as as never)) continue;
      const written = text ? String((text.value as { evaluate: (g: unknown, f: unknown) => unknown }).evaluate({ zoom }, { type: TYPES[f.type], properties: f.props, geometry: [] })) : "";
      if (text && !written) continue;
      out.push(`${f.type} ${written}`);
    }
  return out;
}

describe("trimming a tile", () => {
  it.each(["en", "es"] as const)("leaves in everything the map draws at any zoom (%s)", (lang) => {
    let compared = 0;
    for (const layer of drawn(lang))
      for (let z = 0; z <= 15; z++)
        for (const zoom of z < 15 ? [z, z + 0.45, z + 0.7, z + 0.99] : [15, 15.6, 17, 19]) {
          if (zoom < (layer.minzoom ?? 0) || zoom >= (layer.maxzoom ?? 99)) continue;
          const before = picture(layer, raw, zoom);
          expect(picture(layer, trimTile(raw, z), zoom), `${layer.id} at zoom ${zoom}`).toEqual(before);
          compared += before.length;
        }
    expect(compared).toBeGreaterThan(5000);
  });

  it("draws every layer of the style somewhere, so none asks for what no tile has", () => {
    // The far plates are the build's own (scripts/own-map/plates.ts).
    for (const l of drawn("en").filter((l) => l["source-layer"] !== PLATES)) {
      const zooms = Array.from({ length: 60 }, (_, i) => i / 3).filter((z) => z >= (l.minzoom ?? 0) && z < (l.maxzoom ?? 99));
      expect(zooms.some((z) => picture(l, raw, z).length > 0), l.id).toBe(true);
    }
  });

  it("keeps creeks in concrete beds close in", () => {
    const kinds = (z: number) => readTile(trimTile(writeTile([{ name: "water", extent: 4096, features: ["drain", "ditch", "stream"].map((kind) => feature(2, { kind })) }]), z)).flatMap((l) => l.features.map((f) => f.props.kind));
    expect(kinds(12)).toEqual(["stream"]);
    expect(kinds(13)).toEqual(["drain", "ditch", "stream"]);
  });
  it("makes it small: no other languages, nothing that isn't drawn", () => {
    const text = JSON.stringify(readTile(trimTile(raw, 12)));
    for (const gone of ["wikidata", "name:de", "farmland", "restaurant", "earth", "sort_rank", "611"]) expect(text).not.toContain(gone);
    expect(readTile(trimTile(raw, 3)).map((l) => l.name).sort()).toEqual(["boundaries", "places", "roads", "water"]);
  });

  it("writes a name once when it's the same, but keeps Spanish where it differs from English", () => {
    const names = (props: Props) => readTile(trimTile(writeTile([{ name: "places", extent: 4096, features: [feature(1, { kind: "country", kind_detail: "country", ...props })] }]), 4))[0]!.features[0]!.props;
    expect(names({ name: "Chicago", "name:en": "Chicago", "name:es": "Chicago" })).toEqual({ kind: "country", kind_detail: "country", name: "Chicago" });
    expect(names({ name: "México", "name:en": "Mexico", "name:es": "México" })).toMatchObject({ name: "México", "name:en": "Mexico" });
    expect(names({ name: "Ελλάδα", script: "Greek", "name:en": "Greece", "name:es": "Grecia" })).toMatchObject({ script: "Greek", "name:en": "Greece", "name:es": "Grecia" });
  });

  it("gets a big town back that zoom 7 left out, at its place, and none twice", () => {
    const town = (name: string, population: number, rank: number, x: number, y: number): Feature => ({ type: 1, props: { kind: "locality", kind_detail: "town", name, population, population_rank: rank, min_zoom: 8 }, shape: pointAt(x, y) });
    const places = (...features: Feature[]) => writeTile([{ name: "places", extent: 4096, features }]);
    const below = [
      { dx: 1, dy: 0, tile: places(town("Highlands Ranch", 103_444, 9, 100, 4000), town("Denver", 715_522, 12, 50, 50), town("Kiowa", 723, 2, 10, 10), town("Next Door", 90_000, 8, -20, 10)) },
      { dx: 0, dy: 1, tile: places(town("Highlands Ranch", 103_444, 9, 4300, -96)) },
    ];
    const got = readTile(trimTile(places(town("Denver", 715_522, 12, 2073, 25)), 7, below))[0]!.features;
    expect(got.map((f) => [f.props.name, pointOf(f.shape)])).toEqual([["Denver", [2073, 25]], ["Highlands Ranch", [2098, 2000]]]);
    expect(readTile(trimTile(places(), 7, below))[0]!.features).toHaveLength(2);
    for (const [x, y] of [[0, 0], [-5, 4100]] as [number, number][]) expect(pointOf(pointAt(x, y))).toEqual([x, y]);
  });

  it("keeps shapes and numbers exactly, also negative and big ones", () => {
    const layers = [{ name: "a", extent: 8192, features: [feature(3, { a: -5, b: 1.5, c: 2 ** 35, d: true, e: "é" }), { type: 1 as Kind, props: {}, shape: new Uint8Array(300).fill(200) }] }];
    expect(readTile(writeTile(layers))).toEqual(layers.map((l) => ({ ...l, features: l.features.map((f) => ({ ...f, shape: f.shape })) })));
    expect(() => readTile(writeTile(layers).subarray(0, 40))).toThrow("cut off");
  });
});

describe("houses and house numbers", () => {
  const PUBLIC = JSON.stringify([{ dataset: "NAD", license: "LicenseRef-Public-Domain-US" }]);
  it("keeps only numbers anybody may use", () => {
    expect(isFree(PUBLIC)).toBe(true);
    expect(isFree(JSON.stringify([{ license: "CC0-1.0" }]))).toBe(true);
    for (const no of ["LicenseRef-Proprietary", "CC-BY-4.0", "ODbL-1.0", undefined]) expect(isFree(JSON.stringify([{ license: "CC0-1.0" }, { license: no }]))).toBe(false);
    for (const no of ["[]", "", undefined, "{"]) expect(isFree(no)).toBe(false);
  });
  it("puts each in a tile of its own, with nothing else written there", () => {
    const buildings = writeTile([{ name: "building", extent: 4096, features: [feature(3, { height: 5, sources: "x" }), feature(3, { is_underground: true })] }, { name: "building_part", extent: 4096, features: [feature(3, {})] }]);
    const addresses = writeTile([{ name: "address", extent: 4096, features: [feature(1, { number: "12 1/2", street: "Oak", sources: PUBLIC }), feature(1, { number: "14", sources: JSON.stringify([{ license: "LicenseRef-Proprietary" }]) }), feature(1, { sources: PUBLIC })] }]);
    const { tile, numberTile, ...count } = trimHouses(buildings, addresses);
    expect(count).toEqual({ houses: 1, numbers: 1, left: 1 });
    expect(readTile(tile).map((l) => [l.name, l.features.map((f) => f.props)])).toEqual([["buildings", [{ h: 5 }, { kind: "building_part" }]]]);
    expect(readTile(numberTile).map((l) => [l.name, l.features.map((f) => f.props)])).toEqual([["housenumber", [{ n: "12 1/2" }]]]);
    const none = trimHouses(null, null);
    expect([none.tile.length, none.numberTile.length]).toEqual([0, 0]);
  });
  it("says how high a house is where that's known, and guesses nothing", () => {
    const of = (name: string, ...props: Props[]) => readTile(trimHouses(writeTile([{ name, extent: 4096, features: props.map((p) => feature(3, p)) }]), null).tile)[0]!.features.map((f) => f.props);
    expect(of("building", { height: 7.3 }, { height: 442.1 }, { num_floors: 2 }, { num_floors: 40 }, {}, { height: 0 }, { height: -3 }, { height: 9999 }, { height: 0.2 })).toEqual([{ h: 7.5 }, { h: 442 }, { h: 6.5 }, { h: 132 }, {}, {}, {}, {}, { h: 1 }]);
    expect(of("building", { height: 30, has_parts: true })).toEqual([{ h: 30, p: 1 }]);
    // A part may begin above the ground, but not above its own top.
    expect(of("building_part", { height: 60, min_height: 20 }, { num_floors: 10, min_floor: 3 }, { height: 10, min_height: 12 }, { min_height: 5 })).toEqual([{ h: 60, m: 20 }, { h: 33, m: 10 }, { h: 10 }, {}].map((p) => ({ ...p, kind: "building_part" })));
  });
});

describe("the style", () => {
  it.each(OWN_LOOKS)("is one MapLibre takes, with all names after all ground (%s)", async (look) => {
    const { validateStyleMin } = await import("@maplibre/maplibre-gl-style-spec");
    const s = ownStyle({ look, lang: "en", origin: "https://x.example" });
    expect(validateStyleMin(s as never)).toEqual([]);
    const kinds = s.layers.map((l) => l.type === "symbol");
    expect(kinds.lastIndexOf(false)).toBeLessThan(kinds.indexOf(true));
    // The person's settings know every layer.
    expect(basemapOps(s.layers as unknown as BaseLayer[], DEFAULT_MAP_STYLE, { dark: false, satellite: false })).toHaveLength(s.layers.length);
  });
});

describe("a road's number", () => {
  const number = (props: Props) => Object.values(numberOf(props) ?? {}).reverse().join(" ");
  it("is the first US highway's where several share the road, and there where only the reference has it", () => {
    expect(number({ shield_text: "160", network: "US:US", ref: "US 54;US 160" })).toBe("US:US 54");
    expect(number({ ref: "US 54" })).toBe("US:US 54");
    expect(number({ shield_text: "231", network: "US:US:Business", ref: "US 31W;US 231 Business" })).toBe("US:US 31W");
    expect(number({ shield_text: "70", network: "US:I", ref: "I 70;US 40" })).toBe("US:I 70");
    expect(number({ shield_text: "96", network: "US:KS", ref: "K 96" })).toBe("US:KS 96");
    expect(number({ ref: "I 35;US 77" })).toBe("US:I 35");
  });
  it("is none for a business loop, a county's road and a road without one", () => {
    expect(([{ shield_text: "68", network: "US:US:Business", ref: "US 68 Business" }, { shield_text: "611", network: "US:FL:Pinellas", ref: "CR 611" }, { name: "Main Street" }, { shield_text: "54", network: "US:US", ref: "US 54 Business" }, { ref: "I 35 Business" }] as Props[]).map(numberOf)).toEqual([null, null, null, null, null]);
  });
  it("comes with the US highways from zoom 8 and with the states' from zoom 10", () => {
    const at = (z: number, network: string) => readTile(trimTile(writeTile([{ name: "roads", extent: 4096, features: [{ type: 2, shape: Uint8Array.of(9, 50, 34, 10, 2, 2), props: { kind: "major_road", kind_detail: "trunk", shield_text: "7", network } }] }]), z))[0]!.features[0]!.props.shield_text;
    expect([at(7, "US:US"), at(8, "US:US"), at(9, "US:KS"), at(10, "US:KS")]).toEqual([undefined, "7", undefined, "7"]);
  });
});

describe("open country and towns", () => {
  const pois = (z: number) => readTile(trimTile(writeTile([{ name: "pois", extent: 4096, features: [["nature_reserve", 8], ["military", 10], ["park", 12], ["camp_site", 13], ["golf_course", 11]].map(([kind, min_zoom]) => feature(1, { kind: kind!, min_zoom: min_zoom!, name: "Somewhere" })) }]), z)).flatMap((l) => l.features.map((f) => f.props.kind));
  it("names parks, bases and camp sites from zoom 10, the big ones first", () => {
    expect([pois(9), pois(10), pois(12), pois(13)]).toEqual([[], ["nature_reserve", "military"], ["nature_reserve", "military", "park"], ["nature_reserve", "military", "park", "camp_site"]]);
    expect(pois(14)).toContain("golf_course");
  });
  it("leaves a spot's old name out of a town, and keeps it in the country", () => {
    const spots = (houses: number, z = 14) => readTile(trimTile(writeTile([{ name: "places", extent: 4096, features: [feature(1, { kind: "locality", kind_detail: "locality", name: "Harold Interlocking" }), feature(1, { kind: "neighbourhood", kind_detail: "neighbourhood", name: "Sunnyside" })] }, { name: "buildings", extent: 4096, features: Array.from({ length: houses }, () => feature(3, { kind: "building" })) }]), z)).flatMap((l) => l.features.map((f) => f.props.name));
    expect(spots(10)).toEqual(["Harold Interlocking", "Sunnyside"]);
    expect(spots(300)).toEqual(["Sunnyside"]);
    expect([spots(60, 15), spots(10, 15).length, spots(0, 13)]).toEqual([["Sunnyside"], 2, ["Sunnyside"]]);
  });
});

describe("heights nobody knows", () => {
  /** A square house of `size` steps, a meter each. */
  const house = (x: number, size: number, height?: number): Feature => ({ type: 3, props: { ...(height && { height }) }, shape: shapeOf([[[x, 0], [x + size, 0], [x + size, size], [x, size]]]) });
  const heights = (features: Feature[], side?: number) => readTile(trimHouses(writeTile([{ name: "building", extent: 4096, features }]), null, side).tile)[0]!.features.map((f) => `${f.props.h ?? "none"}${f.props.g ? " guessed" : ""}`);
  it("are those of houses like it nearby, else the usual for its size, and marked", () => {
    const street = [house(0, 12, 8), house(20, 12, 9), house(40, 12, 9)];
    expect(heights([...street, house(60, 12)], 4096)).toEqual(["8", "9", "9", "9 guessed"]);
    // A shed among them isn't as high, nor a house of the same size on the other side of town.
    expect(heights([...street, house(60, 5), house(900, 12), house(1500, 70)], 4096).slice(3)).toEqual(["3.5 guessed", "5 guessed", "7 guessed"]);
  });
  it("stay unknown where nobody says how big a tile is", () => {
    expect(heights([house(0, 12)])).toEqual(["none"]);
  });
});
