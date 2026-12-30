import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { placeIn } from "../../world/shape";
import { sourceOf } from "../../world/sources";
import { tellsOf } from "../../world/tells";
import type { Ask } from "./gather";
import { together } from "./outlines";
import { reader } from "./reader";

const NOW = Date.parse("2026-12-30T10:00:00Z");
const source = sourceOf("ie")!;
/** Two real ones, both for the sea. Those for land here are made from them: none was out in the days we looked. */
const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "../../world/fixtures", `${name}.xml`), "utf8");
const gale = fixture("ie-gale-update");
const geocode = (codes: string[]) => codes.map((c) => `<geocode><valueName>EMMA_ID</valueName><value>${c}</value></geocode>`).join("");
const land = (codes: string[], names: string, more = "") => gale.replace(/<area>.*<\/area>/s, `<area><areaDesc>${names}</areaDesc>${more}${geocode(codes)}</area>`).replace("1; Wind", "10; Rain").replace("Yellow Gale", "Status Orange - Rain").replace("2; yellow; Moderate", "3; orange; Severe");

async function look(files: Record<string, string>, host = "https://cap.met.ie") {
  const asked: string[] = [];
  const how: Ask = async (url) => {
    asked.push(url);
    if (url === "https://www.met.ie/warningsxml/rss.xml") return { body: Buffer.from(`<rss><channel>${Object.keys(files).map((n) => `<item><link>${host}/${n}</link></item>`).join("")}</channel></rss>`), tag: null };
    return { body: Buffer.from(files[url.split("/").at(-1)!]!), tag: null };
  };
  const got = await reader(how)({ source: "ie", now: NOW, dir: mkdtempSync(path.join(tmpdir(), "ireland-")) });
  if ("failed" in got) throw new Error(got.failed);
  return { ...got, asked, tells: tellsOf(got.read, source, NOW).is };
}
const CORK = { lat: 51.898, lon: -8.473 };
const KINSALE = { lat: 51.7075, lon: -8.5306 };
const GWEEDORE = { lat: 55.05, lon: -8.25 };
const DUBLIN = { lat: 53.35, lon: -6.26 };

describe("Ireland", () => {
  it("reads its files from its other host, and from no third one", async () => {
    const { asked, warnings } = await look({ "a.xml": gale });
    expect([asked, warnings.length]).toEqual([["https://www.met.ie/warningsxml/rss.xml", "https://cap.met.ie/a.xml"], 1]);
    for (const host of ["https://www.met.ie", "https://cap.met.ie.example.org", "http://cap.met.ie"]) {
      const other = await look({ "a.xml": gale }, host);
      expect([other.asked.length, other.warnings.length, other.tells]).toEqual([1, 0, "partial"]);
    }
  });

  it("a warning for the sea, whose outlines we don't have, is told with its name, level and times; the country isn't called whole", async () => {
    const { warnings, words, tells } = await look({ "a.xml": gale, "b.xml": fixture("ie-small-craft-all-coasts") });
    expect(tells).toBe("partial");
    expect(warnings).toHaveLength(2);
    expect(warnings.find((w) => w.names["en-GB"] === "Yellow Gale")).toMatchObject({
      danger: "wind", level: { word: "Yellow" }, area: null, atSea: true, where: ["From Roche's Point to Slyne Head to Fair Head"], ends: "2026-12-30T23:59:00.000Z", url: "https://www.met.ie/warnings",
    });
    // Its text is HTML, written as text.
    expect(JSON.stringify([...Object.values(words)])).toContain("Westerly winds will reach force 6 or higher at times.");
    expect(JSON.stringify([...Object.values(words)])).not.toMatch(/&nbsp|<p>/);
  });

  it("one for counties has their outlines, put together, and each place is in or out", async () => {
    const { warnings, exact, tells } = await look({ "a.xml": land(["EI04", "EI06"], "Cork, Donegal") });
    expect(tells).toBe("whole");
    const [w] = warnings;
    expect(w).toMatchObject({ danger: "rain", level: { word: "Orange" }, area: { by: "regions" } });
    expect(w!.area!.lacking).toBeUndefined();
    const at = (p: { lat: number; lon: number }) => placeIn(exact[w!.id]!, p, 10);
    // Kinsale and Gweedore lie in the two parts that another way of joining the outlines lost.
    expect([CORK, KINSALE, GWEEDORE, DUBLIN].map(at)).toEqual(["inside", "inside", "inside", null]);
  });

  it("a number we don't know leaves the others on the map and says that something is missing", async () => {
    for (const codes of [["EI04", "EI99"], ["EI04", "EI805"]]) {
      const { warnings, tells } = await look({ "a.xml": land(codes, "Cork and more") });
      expect([warnings[0]!.area?.lacking, warnings[0]!.where, tells]).toEqual([true, ["Cork and more"], "partial"]);
    }
    for (const codes of [["EI99"], []]) {
      const { warnings, tells } = await look({ "a.xml": land(codes, "Somewhere") });
      expect([warnings[0]!.area, warnings[0]!.where, tells]).toEqual([null, ["Somewhere"], "partial"]);
    }
  });

  it("knows all 26 counties by the service's own numbers", () => {
    const codes = [1, 2, 3, 4, 6, 7, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 29, 30, 31].map((n) => `EI${String(n).padStart(2, "0")}`);
    expect(together("irish", codes).lacking).toBe(false);
    // One capital each, by the name's county.
    const towns: Record<string, [number, number]> = { EI01: [52.836, -6.926], EI03: [52.843, -8.986], EI07: [53.35, -6.26], EI10: [53.274, -9.049], EI11: [52.27, -9.702], EI16: [52.665, -8.624], EI19: [54.004, -6.405], EI20: [53.855, -9.297], EI24: [53.627, -8.189], EI27: [52.259, -7.11], EI30: [52.337, -6.463], EI31: [52.98, -6.044] };
    for (const [code, [lat, lon]] of Object.entries(towns)) expect([code, codes.filter((c) => placeIn(together("irish", [c]).exact, { lat, lon }, 0) === "inside")]).toEqual([code, [code]]);
  });
});
