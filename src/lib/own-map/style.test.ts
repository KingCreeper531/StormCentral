import { createExpression, featureFilter, latest } from "@maplibre/maplibre-gl-style-spec";
import { describe, expect, it } from "vitest";
import { DARK_LAND, DARK_WATER } from "../map/style";
import { CITIES_SOURCE, OWN_LOOKS, ownStyle, type OwnLook } from "./style";

const layer = ownStyle({ look: "light", lang: "en", origin: "https://example.com" }).layers.find((l) => l.id === "roadname_pri") as unknown as { filter: never };
const named = (name: string, zoom: number, more: Record<string, unknown> = {}) => featureFilter(layer.filter, "layers[0].filter").filter({ zoom } as never, { type: 2, properties: { kind: "major_road", kind_detail: "primary", name, ...more } } as never);

describe("the names of streets on our own map", () => {
  it("are there from the start in Latin letters, whatever they begin with", () => {
    for (const name of ["Main Street", "9th Avenue", "Łódzka", "ʻOlohana Street", "’Aiea Heights Drive", "Ấp Bắc", "Đường 3 Tháng 2"]) expect(named(name, 14), name).toBe(true);
  });
  it("come close in where few who look can read them", () => {
    for (const name of ["شارع التحرير", "新大橋通り", "Невский проспект", "Λεωφόρος Συγγρού"]) expect([named(name, 14), named(name, 17)], name).toEqual([false, true]);
  });
  it("stay as they are on CARTO's tiles", () => {
    expect(named("شارع التحرير", 14, { sort_rank: 400 })).toBe(true);
  });
});

const layers = (look: OwnLook) => ownStyle({ look, lang: "en", origin: "https://example.com" }).layers as unknown as { id: string; filter: never; paint: Record<string, never> }[];
const paint = (look: OwnLook, id: string) => layers(look).find((l) => l.id === id)!.paint as Record<string, unknown>;
const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i]!, 0);
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe("what people find themselves by", () => {
  it("has water one can tell from the land", () => {
    expect(contrast(DARK_WATER, DARK_LAND)).toBeGreaterThan(1.15);
    for (const look of OWN_LOOKS) expect(contrast(paint(look, "water")["fill-color"] as string, paint(look, "background")["background-color"] as string), look).toBeGreaterThan(1.15);
    expect(paint("dark", "water")["fill-color"]).toBe(DARK_WATER);
  });

  it("writes parks, waters and districts as clear as a street's name, which the rain doesn't swallow", () => {
    for (const look of OWN_LOOKS)
      for (const id of ["poi_place", "waterway_label", "place_suburb"]) {
        const p = paint(look, id);
        expect(contrast(p["text-color"] as string, p["text-halo-color"] as string), `${look} ${id}`).toBeGreaterThan(6.5);
        expect(p["text-halo-width"], `${look} ${id}`).toBe(2);
      }
    expect(paint("dark", "watername_lake")["text-halo-width"]).toEqual(["interpolate", ["linear"], ["zoom"], 10.5, 1, 11, 2]);
  });

  it("shows the big roads and the towns of the dark map from afar", () => {
    const afar = (id: string) => (paint("dark", id)["line-color"] as unknown as { stops: [number, string][] }).stops[0]!;
    for (const id of ["road_trunk_case", "road_pri_case", "road_mot_case"]) {
      expect(afar(id)[0], id).toBeGreaterThanOrEqual(9);
      expect(contrast(afar(id)[1], DARK_LAND), id).toBeGreaterThan(2);
    }
    // The many small rivers stay under the roads.
    expect(contrast(afar("waterway")[1], DARK_LAND)).toBeLessThan(1.9);
    expect(contrast(paint("dark", "landuse_town")["fill-color"] as string, DARK_LAND)).toBeGreaterThan(1.13);
  });

  it("writes small places so that they are read over rain", () => {
    for (const look of OWN_LOOKS)
      for (const id of ["place_town", "place_village"]) {
        const p = paint(look, id);
        expect(contrast(p["text-color"] as string, p["text-halo-color"] as string), `${look} ${id}`).toBeGreaterThan(5.5);
        expect(p["text-halo-width"], `${look} ${id}`).toBeGreaterThanOrEqual(1.8);
      }
  });

  /** What a layer of the dark map draws of a place at a zoom of the tiles. */
  const drawn = (id: string, properties: Record<string, unknown>, zoom: number) => featureFilter(layers("dark").find((l) => l.id === id)!.filter, "filter").filter({ zoom } as never, { type: 1, properties } as never);
  const far = (ownStyle({ look: "dark", lang: "en", origin: "https://example.com" }).sources[CITIES_SOURCE] as unknown as { data: { features: { properties: { name: string; kind: string } }[] } }).data.features.map((f) => f.properties);

  it("names the big cities at every zoom, and once", () => {
    // As they are in the tiles of January 2027, from the zoom each one's name on the list ends: min_zoom and population_rank.
    const inTiles: Record<string, [until: number, min_zoom: number, rank: number]> = {
      Denver: [4, 4, 12], Minneapolis: [4, 4, 12], Detroit: [4, 4, 12], "Saint Louis": [4, 4, 12], Dallas: [5, 4, 12], "Kansas City": [4, 5, 12],
      "Salt Lake City": [5, 4, 11], Boston: [5, 4, 12], Nashville: [5, 5, 11], Anchorage: [5, 3, 10], Honolulu: [5, 4, 11], "San Diego": [5, 4, 12], Austin: [5, 5, 12], Charlotte: [5, 5, 11], Indianapolis: [5, 5, 12], "Oklahoma City": [5, 5, 11],
      "New York": [5, 2, 14], "Los Angeles": [5, 2, 14], Chicago: [5, 3, 13], Houston: [5, 3, 12], "San Francisco": [5, 3, 12],
      Billings: [6, 6, 9], "San Juan": [7, 8, 10], Ponce: [7, 8, 9], "Mayagüez": [7, 8, 8],
      "Montréal": [5, 4, 12], Halifax: [5, 4, 10],
      "Līhuʻe": [7, 7, 6], Wasilla: [7, 7, 5], Healy: [8, 8, 2], Talkeetna: [8, 7, 3],
    };
    const starts: Record<string, number> = { "Līhuʻe": 5, Wasilla: 6, Healy: 5, Talkeetna: 6 };
    // Beside El Paso, and missing in the tiles before 11.
    expect([9, 10, 11].map((z) => far.some((p) => p.name === "Ciudad Juárez" && drawn("place_city_far", p, z)))).toEqual([false, true, false]);
    expect(far.filter((p) => p.kind === "locality" && p.name !== "Ciudad Juárez").map((p) => p.name).sort()).toEqual(Object.keys(inTiles).sort());
    for (const [name, [, min_zoom, population_rank]] of Object.entries(inTiles))
      for (let z = starts[name] ?? 3; z <= 8; z++) {
        const own = far.filter((p) => p.name === name && drawn("place_city_far", p, z)).length;
        // Also where the tiles have it sooner than the list ends.
        const theirs = drawn("place_city_dot", { kind: "locality", kind_detail: "city", name, population_rank, min_zoom }, z) ? 1 : 0;
        expect(own + theirs, `${name} at ${z}`).toBe(1);
      }
    expect(drawn("place_city_dot", { kind: "locality", kind_detail: "city", name: "Phoenix", population_rank: 12, min_zoom: 3 }, 3)).toBe(true);
    // Where two of them are too close the bigger one stays.
    const people = (name: string) => -(far.find((p) => p.name === name) as unknown as { order: number }).order;
    expect([people("Houston") > people("Austin"), people("Los Angeles") > people("San Diego"), people("New York") > people("Boston"), people("Saint Louis") > people("Kansas City")]).toEqual([true, true, true, true]);
    // Chicago's name lay over Detroit at zoom 3, and has room on the other side of its dot.
    expect(people("Detroit")).toBeGreaterThan(people("Chicago"));
    expect((layers("dark").find((l) => l.id === "place_city_far") as unknown as { layout: Record<string, unknown> }).layout["symbol-sort-key"]).toEqual(["coalesce", ["get", "order"], 0]);
    expect(far.filter((p) => p.kind === "region").map((p) => p.name)).toEqual(["Puerto Rico"]);
  });

  it("keeps the dot and the name beside it until zoom 11, and then writes the name alone: every tile has the one or the other, also on a tilted map", () => {
    const all = layers("dark") as unknown as { id: string; minzoom?: number; maxzoom?: number }[];
    const layer = (id: string) => all.find((l) => l.id === id)!;
    // No limit of the layer: near by, a map tilted at zoom 10 has tiles of 11 and 12, and far off one at 12 has tiles of 9.
    expect(layer("place_city_dot").maxzoom).toBeUndefined();
    for (const id of ["place_city", "place_town", "place_village"]) expect(layer(id).minzoom, id).toBe(9);
    const at = (kind_detail: string, zoom: number) => ["place_city_dot", `place_${kind_detail}`].filter((id) => drawn(id, { kind: "locality", kind_detail, name: "X", population_rank: 6, min_zoom: 8 }, zoom));
    for (const kind of ["city", "town", "village"]) for (let z = 8; z <= 14; z++) expect(at(kind, z), `${kind} at ${z}`).toEqual([z < 11 ? "place_city_dot" : `place_${kind}`]);
    expect(paint("dark", "place_city_dot")["icon-opacity"]).toEqual(["interpolate", ["linear"], ["zoom"], 10, 1, 11, 0]);
  });

  it("draws each of the widest roads as one line until zoom 9: nobody sees a second one in it, and moving the map got slower", () => {
    const all = layers("dark") as unknown as { id: string; minzoom?: number }[];
    for (const road of ["pri", "trunk", "mot"]) expect(all.find((l) => l.id === `road_${road}_fill`)!.minzoom, road).toBeGreaterThanOrEqual(9);
  });

  it("names islands the weather service warns by, in letters the map's font has, and never twice", () => {
    const islands = far.filter((p) => p.kind === "island");
    expect(islands.map((p) => p.name)).toEqual(expect.arrayContaining(["Oʻahu", "Kauaʻi", "Molokaʻi", "Lānaʻi", "Maui", "Big Island", "Vieques", "Culebra", "St. Thomas", "St. Croix", "Guam"]));
    // The okina is U+02BB, not a quotation mark. The font has it and the long vowels (public/fonts/map).
    for (const { name } of islands) expect(name).toMatch(/^[A-Za-z. ʻā]+$/);
    // Culebra's town has its name from 7 on.
    expect([6, 7].map((z) => islands.some((p) => p.name === "Culebra" && drawn("place_island", p, z)))).toEqual([true, false]);
    for (const p of islands) for (let z = 3; z <= 13; z++) expect(drawn("place_city_far", p, z)).toBe(false);
  });

  it("writes the list's names in Spanish where the tiles do", () => {
    const named = (lang: "en" | "es") => {
      const style = ownStyle({ look: "dark", lang, origin: "https://example.com" });
      const field = (style.layers.find((l) => l.id === "place_city_far") as unknown as { layout: Record<string, unknown> }).layout["text-field"];
      return (style.sources[CITIES_SOURCE] as unknown as { data: { features: { properties: Record<string, string> }[] } }).data.features
        .map((f) => String((createExpression(field as never, latest.layout_symbol["text-field"] as never).value as { evaluate: (g: unknown, f: unknown) => unknown }).evaluate({ zoom: 4 }, { type: "Point", properties: f.properties, geometry: [] })));
    };
    expect(named("en")).toEqual(expect.arrayContaining(["New York", "Saint Louis", "Boston", "Montreal"]));
    expect(named("es")).toEqual(expect.arrayContaining(["Nueva York", "San Luis", "Boston", "Los Ángeles", "Ciudad de Oklahoma", "Indianápolis", "Montreal"]));
    expect(named("es")).not.toContain("New York");
  });

  it("names the Land Between the Lakes from zoom 9 until the tiles do", () => {
    const at = (z: number) => far.filter((p) => p.kind === "park" && drawn("poi_far", p, z)).map((p) => p.name);
    expect([8, 9, 11, 12].map((z) => at(z).length)).toEqual([0, 1, 1, 0]);
    expect(far.filter((p) => p.kind === "park").some((p) => drawn("place_city_far", p, 9))).toBe(false);
  });

  it("names New York's boroughs from zoom 10 on, before every other district", () => {
    const place = { kind: "neighbourhood", kind_detail: "suburb", population_rank: 12 };
    for (const name of ["Manhattan", "Brooklyn", "Queens", "The Bronx", "Staten Island"]) {
      const own = far.find((p) => p.name === name)!;
      expect([9, 10, 12, 13].map((z) => drawn("place_city_far", own, z)), name).toEqual([false, true, true, false]);
    }
    expect([drawn("place_borough", place, 13), drawn("place_suburb", place, 13)]).toEqual([true, false]);
    const small = { ...place, kind: "macrohood", kind_detail: "quarter", population_rank: 1 };
    expect([drawn("place_borough", small, 12), drawn("place_suburb", small, 12)]).toEqual([false, true]);
    // What is drawn later in the list gets its place first.
    const order = layers("dark").map((l) => l.id);
    expect(order.indexOf("place_borough")).toBeGreaterThan(order.indexOf("place_suburb"));
  });

  it("leaves out what isn't a place until close in", () => {
    const from = (id: string, properties: Record<string, unknown>) => [11, 12, 13, 14, 15, 16].find((z) => drawn(id, { kind: "locality", min_zoom: 11, ...properties }, z));
    expect(from("place_village", { kind_detail: "village", name: "Edgewater", population_rank: 6 })).toBe(11);
    expect(from("place_village", { kind_detail: "hamlet", name: "Morsemere", population_rank: 2 })).toBe(11);
    expect(from("place_village", { kind_detail: "hamlet", name: "Teterboro", population_rank: 1 })).toBe(11); // Out in the country they are the only names.
    for (const [kind_detail, name] of [["hamlet", "HMS Bounty"], ["hamlet", "North End Business District"], ["locality", "Harold Interlocking"], ["isolated_dwelling", "X"]]) expect(from("place_village", { kind_detail, name, population_rank: 3 }), name).toBe(16);
    expect(from("place_village", { kind_detail: "village", name: "Communipaw", population_rank: 4 })).toBe(13);
    expect(from("poi_place", { kind: "attraction", name: "Times Square Ball" })).toBe(15);
    expect(from("poi_place", { kind: "stadium", name: "Kaseya Center" })).toBe(11); // The layer itself begins at 14.
  });

  it("names states where the country's own name goes, the narrow ones a zoom later", () => {
    const at = (name: string) => [3, 4, 5].filter((z) => z >= (layers("dark").find((l) => l.id === "place_state") as unknown as { minzoom: number }).minzoom && drawn("place_state", { kind: "region", name }, z));
    expect([at("Kansas"), at("New Jersey")]).toEqual([[4, 5], [5]]);
    const country = (name: string) => [3, 4].filter((z) => drawn("place_country", { kind: "country", name }, z));
    expect([country("United States"), country("Canada")]).toEqual([[3], [3, 4]]);
    // Paler than the cities.
    for (const look of OWN_LOOKS) expect(contrast(paint(look, "place_state")["text-color"] as string, paint(look, "place_state")["text-halo-color"] as string), look).toBeLessThan(contrast(paint(look, "place_town")["text-color"] as string, paint(look, "place_town")["text-halo-color"] as string));
  });

  it("names small places that stand alone early, and no suburb", () => {
    const town = (population_rank: number, min_zoom: number) => [4, 5, 6, 7].filter((z) => drawn("place_city_dot", { kind: "locality", kind_detail: "town", name: "X", population_rank, min_zoom }, z));
    expect(town(4, 4)).toEqual([4, 5, 6, 7]); // Nome
    expect(town(5, 5)).toEqual([5, 6, 7]); // Kodiak
    expect(town(12, 5)).toEqual([4, 5, 6, 7]); // Columbus
    expect(town(9, 8)).toEqual([7]);
    expect(town(4, 8)).toEqual([]);
  });
});
