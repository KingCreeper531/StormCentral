#!/usr/bin/env node
/**
 * The areas Japan's warnings are given for: src/lib/server/data/japan-areas.json.gz, their official outlines and English
 * names, both from the Japan Meteorological Agency. Neighbors share their borders, so that areas can be put together
 * without a seam (lib/server/world/japan-areas.ts). When the agency splits an area its GIS page says so; until this
 * runs again such a one is told as an area we can't draw, never left out.
 *
 *   In a folder of its own, from https://www.data.jma.go.jp/developer/gis.html (市町村等（気象警報等）) and .../multilingual.html:
 *     unzip <AreaInformationCity_weather_GIS>.zip -d gis && unzip jma_multilingual.xlsx -d sheet
 *     curl -o names.json https://www.data.jma.go.jp/multi/data/dictionary/city.json
 *     npx mapshaper@0.8 gis/*.shp encoding=utf8 -simplify dp interval=150 keep-shapes -o city.json format=topojson
 *   node scripts/japan-areas.mjs <folder>
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const read = (name) => readFileSync(path.join(process.argv[2], name), "utf8");
const plain = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/\s+/g, " ").trim();

/** Names by the Japanese one, from the dictionary's sheet: only those with one English name. */
const strings = [...read("sheet/xl/sharedStrings.xml").matchAll(/<si>(.*?)<\/si>/gs)].map(([, s]) => plain([...s.replace(/<rPh.*?<\/rPh>/gs, "").matchAll(/<t[^>]*>([^<]*)/g)].map((m) => m[1]).join("")));
const bySheet = new Map();
for (const [, row] of read("sheet/xl/worksheets/sheet2.xml").matchAll(/<row (.*?)<\/row>/gs)) {
  const cell = (c) => strings[Number(new RegExp(`<c r="${c}\\d+"[^>]*t="s"[^>]*><v>(\\d+)`).exec(row)?.[1])];
  const [kind, ja, en] = [cell("C"), cell("D"), cell("E")];
  if (/^市町村/.test(kind ?? "") && ja && en) bySheet.set(ja, bySheet.has(ja) && bySheet.get(ja) !== en ? null : en);
}

const names = JSON.parse(read("names.json"));
const topo = JSON.parse(read("city.json"));
const areas = {};
let without = 0;
for (const g of Object.values(topo.objects)[0].geometries) {
  const { regioncode: code, name } = g.properties;
  // One island in the file has no code: no warning can name it.
  if (!/^\d{7}$/.test(code ?? "")) continue;
  const en = plain(names[code]?.english ?? "") || bySheet.get(name) || null;
  if (!en) without++;
  (areas[code] ??= { name: en, rings: [] }).rings.push(...(g.type === "Polygon" ? [g.arcs] : g.arcs).flat());
}
const file = path.join(import.meta.dirname, "../src/lib/server/data/japan-areas.json.gz");
const packed = gzipSync(JSON.stringify({ scale: topo.transform.scale, translate: topo.transform.translate, arcs: topo.arcs.map((a) => a.flat()), areas }), { level: 9 });
writeFileSync(file, packed);
console.log(`${Object.keys(areas).length} areas, ${without} without an English name, ${packed.length} bytes`);
