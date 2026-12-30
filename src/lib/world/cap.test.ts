import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readCap, timeOf } from "./cap";
import { inEffect } from "./in-effect";
import { placeIn, shapeOf, shareIn } from "./shape";
import { sourceOf } from "./sources";
import { readXml } from "./xml";

/** Real files of Dec 2026, with fewer corners and places, and without people's names and addresses. */
const file = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", `${name}.xml`), "utf8");
const read = (name: string, as = name.slice(0, 2)) => readCap(file(name), sourceOf(as)!);
const at = (iso: string) => Date.parse(iso);
const EVENING = at("2026-12-28T20:30:00Z");
const holds = (names: string[], as: string, now = EVENING) => inEffect(names.map((n) => read(n, as)), sourceOf(as)!, now).out.map((o) => o.warning);

describe("a real file of each kind", () => {
  it("Germany's: eight languages are one warning, with its own color, a hole in its shape, and only above 800 m", () => {
    const { warnings } = read("de-gusts-with-hole-above-800m");
    expect(warnings).toHaveLength(1);
    const [{ warning: w, words, undrawn }] = warnings as [(typeof warnings)[number]];
    expect(words.map((x) => x.lang)).toEqual(expect.arrayContaining(["de-DE", "en", "es"]));
    expect(words).toHaveLength(8);
    // CAP says "Moderate": orange there, yellow in Norway.
    expect(w).toMatchObject({ source: "de", danger: "wind", severity: "Moderate", level: { word: "Orange", color: "#fb8c00" }, above: 800, begins: "2026-12-27T23:00:00.000Z", ends: "2026-12-28T23:00:00.000Z" });
    expect(w.names["de-DE"]).toBe("STURMBÖEN");
    expect(w.area?.by).toBe("drawn");
    const rings = w.area!.geometry.type === "Polygon" ? [w.area!.geometry.coordinates] : w.area!.geometry.coordinates;
    expect(rings.some((p) => p.length > 1)).toBe(true);
    expect(undrawn).toBe(false);
  });

  it("Germany's for the coast has neither shape nor end: it stays while the list has it, and counts as undrawn without the service's outlines", () => {
    const now = at("2027-01-20T00:00:00Z");
    const { out, undrawn } = inEffect([read("de-coast-no-end-no-shape")], sourceOf("de")!, now);
    expect(out[0]!.warning).toMatchObject({ area: null, ends: null, level: { word: "Yellow" } });
    expect(out[0]!.warning.endUnclear).toBeUndefined();
    expect(out[0]!.warning.where).toEqual(["Östlich Fehmarn bis Rügen"]);
    expect(undrawn).toBe(1);
  });

  it("a splinter too narrow for the map, as beside Mexico's large shapes, is known all the same and nothing is missing; one far off is", () => {
    const within = sourceOf("mx")!.within;
    const [large, splinter, far] = ["16,-95 16,-94 17,-94 17,-95 16,-95", "16.1610,-95.1940 16.1615,-95.1943 16.1620,-95.1940 16.1610,-95.1940", "46,-95 46,-94 47,-94 46,-95"];
    const { geometry, exact, bad } = shapeOf([large, splinter], [], [], within);
    expect([geometry?.type, exact.length, bad]).toEqual(["Polygon", 2, 0]);
    expect(placeIn(exact, { lat: 16.1615, lon: -95.194 }, 10)).toBe("inside");
    expect(placeIn(exact, { lat: 32.5, lon: -117 }, 10)).toBeNull();
    expect(shapeOf([large, far], [], [], within).bad).toBe(1);
    // Corners in the wrong order: lost to the map, though it's 100 km wide.
    expect(shapeOf([large, "18,-95 19,-94 18,-94 19,-95 18,-95"], [], [], within).bad).toBe(1);
  });

  it("Norway's: two languages, level yellow for the same severity, and a cancelled one with its old outline is none", () => {
    expect(holds(["no-blowing-snow"], "no")).toMatchObject([{ danger: "snow", severity: "Moderate", level: { word: "Yellow" }, area: { by: "drawn" }, names: { no: "Kraftig snøfokk", "en-GB": "Blowing snow" } }]);
    expect(holds(["no-cancel-green"], "no", at("2026-12-28T20:05:00Z"))).toEqual([]);
  });

  it("Norway's more exact name is shown, each language's own; danger, level and what they set go by the event as before", () => {
    const now = at("2026-12-29T06:45:00Z");
    expect(holds(["no-storm-event-gale"], "no", now)).toMatchObject([{ danger: "wind", severity: "Moderate", level: { word: "Yellow" }, names: { no: "Storm", "en-GB": "Gale" } }]);
    expect(holds(["no-severe-icing"], "no", now)).toMatchObject([{ danger: "ship-ice", severity: "Severe", level: { word: "Orange" }, names: { no: "Sterk ising på skip", "en-GB": "Severe icing on ships" } }]);

    const no = sourceOf("no")!;
    for (const name of ["no-storm-event-gale", "no-severe-icing", "no-blowing-snow"]) {
      const before = readCap(file(name), { ...no, exactName: undefined }).warnings;
      const { warnings } = read(name);
      // All but the names is the same, to the last field; the issuer's own text keeps both.
      expect(warnings.map((w) => ({ ...w, warning: { ...w.warning, names: null } }))).toEqual(before.map((w) => ({ ...w, warning: { ...w.warning, names: null } })));
    }
    // Only in Norwegian: English keeps its own word for the event, and never gets the Norwegian one.
    const [norwegian, english] = file("no-severe-icing").split("<language>en-GB</language>");
    const bare = readCap([norwegian, english!.replace("eventAwarenessName", "somethingElse")].join("<language>en-GB</language>"), no);
    expect(bare.warnings[0]!.warning.names).toEqual({ no: "Sterk ising på skip", "en-GB": "Icing" });
  });

  it("Botswana's: a message marked as a test withdrew a real one. It's neither gone nor certain, and its follower stands", () => {
    const [second, first] = holds(["bw-heat-1", "bw-heat-2", "bw-heat-test-cancel"], "bw");
    expect(second!.maybeWithdrawn).toBeUndefined();
    expect(first).toMatchObject({ danger: "heat", maybeWithdrawn: true });
    expect(holds(["bw-heat-1", "bw-heat-2", "bw-heat-test-cancel"], "bw")).toHaveLength(2);
  });

  it("Guyana's ends before it was sent: shown with its end unclear for two days, not dropped and not for good", () => {
    expect(holds(["gy-ends-before-sent"], "gy", at("2026-12-08T14:00:00Z"))).toMatchObject([{ ends: null, endUnclear: true, danger: "thunderstorm" }]);
    expect(holds(["gy-ends-before-sent"], "gy")).toEqual([]);
  });

  it("Ecuador's: no level of ours for its Extreme, in Spanish though the feed says English, and it begins later", () => {
    expect(holds(["ec-extreme-rain"], "ec")).toMatchObject([{ severity: "Extreme", level: null, begins: "2026-12-28T21:00:00.000Z", names: { es: "lluvia tormenta eléctrica" } }]);
  });

  it("Mauritius draws circles, Madagascar's code speaks against its words", () => {
    expect(read("mu-circle").warnings[0]!.warning).toMatchObject({ danger: "waves", area: { by: "drawn" } });
    expect(read("mg-wind-with-rain-code").warnings[0]!.warning.danger).toBe("other");
  });

  it("Iceland's marks a snowstorm to come as all clear; it's shown all the same", () => {
    expect(holds(["is-snowstorm-allclear"], "is")).toMatchObject([{ danger: "snow", level: { word: "Yellow" }, begins: "2026-12-29T23:00:00.000Z" }]);
  });

  it("Iceland's marks an update that keeps a snowstorm going as all clear too: it's shown in the old one's place, until it ends or is cancelled", () => {
    const is = sourceOf("is")!;
    const update = read("is-snowstorm-update-allclear");
    expect(update).toMatchObject({ type: "Update", about: ["is-imo-2f185eee-75c2-4a4b-aaa4-2009569935a7"] });
    const old = { ...read("is-snowstorm-allclear"), id: "is-IMO-2f185eee-75c2-4a4b-aaa4-2009569935a7" };
    const of = (now: string, ...m: (typeof update)[]) => inEffect(m, is, at(now)).out.map((o) => o.warning);
    expect(of("2026-12-29T22:00:00Z", old, update)).toMatchObject([{ id: "is:is-IMO-08459b12-518e-4337-a280-806f49206371", danger: "snow", level: { word: "Yellow" }, begins: "2026-12-30T17:00:00.000Z", ends: "2026-12-30T22:00:00.000Z" }]);
    expect(of("2026-12-30T22:00:00Z", old, update)).toEqual([]);
    expect(of("2026-12-29T22:00:00Z", update, { ...update, id: "x", type: "Cancel", about: [update.id.toLowerCase()], warnings: [] })).toEqual([]);
    // Where the mark can be believed, an update with it is over.
    expect(readCap(file("is-snowstorm-update-allclear"), { ...is, clearsFalsely: undefined }).warnings).toEqual([]);
  });

  it("Iceland's list has only what holds: an update of one that's gone from it puts no doubt on the region's others, nor two on each other", () => {
    const is = sourceOf("is")!;
    const update = read("is-snowstorm-update-allclear");
    // The yellow phase, and an orange one after it, of the same moment and region: each replaces one that isn't in the list.
    const next = readCap(file("is-snowstorm-update-allclear").replaceAll("is-IMO-08459b12", "is-IMO-1").replaceAll("is-IMO-2f185eee", "is-IMO-2").replaceAll("<value>Yellow", "<value>Orange").replaceAll("2026-12-30T22:00", "2026-12-31T04:00").replaceAll("2026-12-30T17:00", "2026-12-30T22:00"), is);
    const got = inEffect([update, next], is, at("2026-12-29T22:00:00Z"));
    expect(got.out.map((o) => [o.warning.level?.word, o.warning.maybeWithdrawn])).toEqual([["Orange", undefined], ["Yellow", undefined]]);
    // As a list of what was sent, both would be in doubt.
    expect(inEffect([update, next], { lists: "sent" }, at("2026-12-29T22:00:00Z")).out.map((o) => o.warning.maybeWithdrawn)).toEqual([true, true]);
    // A Cancel that names none there still does.
    expect(inEffect([update, { ...next, type: "Cancel", about: ["typo"], warnings: [] }], is, at("2026-12-29T22:00:00Z")).out[0]!.warning.maybeWithdrawn).toBe(true);
    // One without a clear end stays while the list names it.
    const unclear = readCap(file("is-snowstorm-update-allclear").replaceAll("<expires>2026-12-30T22", "<expires>2026-08-30T22"), is);
    expect(inEffect([unclear], is, at("2027-01-05T00:00:00Z"))).toMatchObject({ lapsed: 0, out: [{ warning: { ends: null, endUnclear: true } }] });
  });

  it("Finland's, Algeria's and Mexico's: levels, languages, and an end in August that is a mistake", () => {
    expect(holds(["fi-sea-wind"], "fi")).toMatchObject([{ danger: "wind", level: { word: "Yellow" } }]);
    expect(holds(["dz-rain"], "dz")).toMatchObject([{ danger: "rain", level: null, severity: "Severe", names: { "fr-FR": "PLUIE", "en-US": "Rain", "ar-AR": "أمطار" } }]);
    expect(holds(["mx-ends-in-august"], "mx")).toMatchObject([{ ends: null, endUnclear: true }]);
    expect(JSON.stringify(read("mx-ends-in-august"))).not.toContain("Private Name");
  });

  it("New Zealand's watch keeps its own name and shade: it's no warning", () => {
    expect(holds(["nz-watch"], "nz")).toMatchObject([{ names: { "en-US": "Severe Thunderstorm Watch" }, level: { word: "Yellow", color: "#ffeb18" } }]);
    expect(sourceOf("nz")!.ownTitle).toBe(true);
  });

  it("only Germany's red and violet lead a page, not its heat's color nor a pre-warning, and no other country's Extreme", () => {
    const de = (severity: string, rest: [string, string][] = []) => readCap(rest.reduce((x, [a, b]) => x.replaceAll(a, b), file("de-gusts-update").replaceAll("<severity>Moderate", `<severity>${severity}`)), sourceOf("de")!).warnings[0]!.warning;
    expect(["Minor", "Moderate", "Severe", "Extreme"].map((x) => [de(x).level?.word, !!de(x).leads])).toEqual([["Yellow", false], ["Orange", false], ["Red", true], ["Violet", true]]);
    expect(de("Severe", [["STURMBÖEN", "EXTREME HITZE"]]).leads).toBeUndefined();
    expect(de("Severe", [["<urgency>Immediate", "<urgency>Future"]]).leads).toBeUndefined();
    expect(holds(["ec-extreme-rain"], "ec")[0]!.leads).toBeUndefined();
    // Red where the service itself speaks of danger to life or of acting now; its other levels don't.
    for (const [as, name, color] of [["no", "no-blowing-snow", "; {};"], ["ie", "ie-gale-update", "; {};"], ["is", "is-snowstorm-allclear", "<value>{}</value>"], ["fi", "fi-sea-wind", "<value>{}</value>"], ["nz", "nz-watch", "<value>{}</value>"]] as const) {
      const real = file(name);
      const own = ["yellow", "orange", "red"].find((c) => real.toLowerCase().includes(color.replace("{}", c)))!;
      const leads = (to: string) => !!readCap(real.replace(new RegExp(color.replace("{}", own), "gi"), color.replace("{}", to)), sourceOf(as)!).warnings[0]!.warning.leads;
      expect([as, ...["yellow", "orange", "red"].map(leads)]).toEqual([as, false, false, true]);
    }
  });

  it("never passes on a forecaster's name or address", () => {
    expect(JSON.stringify(read("tc-private-name"))).not.toMatch(/Private Name|forecaster@|@/);
  });

  it("a cancellation takes away what it names, whichever comes first", () => {
    const [a, b] = [read("bw-heat-1"), read("bw-heat-test-cancel")];
    const real = { ...b, status: "Actual" };
    for (const order of [[a, real], [real, a]]) expect(inEffect(order, sourceOf("bw")!, EVENING).out).toEqual([]);
    expect(inEffect([{ ...a, about: [a.id.toLowerCase()], type: "Update" }], sourceOf("bw")!, EVENING).out).toHaveLength(1);
  });

  it("ends when it says", () => {
    const end = at("2026-12-29T12:00:00Z");
    expect([holds(["bw-heat-2"], "bw", end - 1).length, holds(["bw-heat-2"], "bw", end).length]).toEqual([1, 0]);
  });

  it("one of an unknown status or type can't be read, so the list isn't whole", () => {
    for (const [from, to] of [["Actual", "actual"], ["Actual", ""], [">Alert<", ">alert<"], [">Alert<", ">Warning<"]] as const) expect(() => readCap(file("bw-heat-2").replace(from, to), sourceOf("bw")!)).toThrow();
  });
  it("a cancellation whose reference fits none puts a doubt on the older one of its very subject", () => {
    const [a, b] = [read("bw-heat-1"), read("bw-heat-2")];
    const wrong = { ...read("bw-heat-test-cancel"), status: "Actual", about: ["urn:oid:typo"] };
    expect(inEffect([a, b, wrong], sourceOf("bw")!, EVENING).out.map((o) => !!o.warning.maybeWithdrawn)).toEqual([true, true]);
    expect(inEffect([a, { ...wrong, subject: "another" }], sourceOf("bw")!, EVENING).out[0]!.warning.maybeWithdrawn).toBeUndefined();
  });
  it("one left out without a word that it's over is counted", () => {
    expect(inEffect([read("gy-ends-before-sent")], sourceOf("gy")!, EVENING)).toMatchObject({ out: [], lapsed: 1 });
  });
  describe("Mexico's cold front whose end lies in August, and what the service sent after it", () => {
    const old = read("mx-ends-in-august");
    // The first of them was sent in the same minute, with a right end; the last had ended at 16:00 on Dec 29.
    const [same, next, last] = [4715, 4716, 4717].map((n) => read(`mx-cold-front-${n}`)) as [typeof old, typeof old, typeof old];
    const [DURING, AFTER] = [at("2026-12-30T03:59:00Z"), at("2026-12-30T04:01:00Z")];
    const of = (now: number, ...messages: (typeof old)[]) => {
      const { out, lapsed } = inEffect(messages, sourceOf("mx")!, now);
      return [out.map((o) => o.warning.id), lapsed];
    };
    const changed = (name: string, ...changes: [string | RegExp, string][]) => readCap(changes.reduce((x, [from, to]) => {
      expect(x.replace(from, to)).not.toBe(x);
      return x.replace(from, to);
    }, file(name)), sourceOf("mx")!);

    it("stays for its 48 hours, its end unclear, whatever came after it", () => {
      expect(of(DURING, old, same, next, last)).toEqual([["mx:avisossmn-frentefrio-4714"], 0]);
      expect(inEffect([old, same, next, last], sourceOf("mx")!, DURING).out[0]!.warning).toMatchObject({ ends: null, endUnclear: true });
    });
    it("is dropped then, and the list is whole, for the service has spoken of the same again", () => {
      expect(of(AFTER, old, same, next, last)).toEqual([[], 0]);
      expect(of(AFTER, last, old)).toEqual([[], 0]);
      // One that still runs says the same, and is shown itself.
      const running = changed("mx-cold-front-4717", ["2026-12-29T10:00:00", "2026-12-31T10:00:00"]);
      expect(of(AFTER, old, running)).toEqual([["mx:avisossmn-frentefrio-4717"], 0]);
    });
    it("without a later one the list isn't whole", () => {
      expect(of(AFTER, old)).toEqual([[], 1]);
      expect(of(AFTER, old, same)).toEqual([[], 1]);
    });
    it("nor with a later one of another kind, or whose kind can't be read", () => {
      expect(of(AFTER, old, changed("mx-cold-front-4717", ["Aviso de Frente Frío", "Aviso de Lluvias"]))).toEqual([[], 1]);
      expect(of(AFTER, old, changed("mx-cold-front-4717", ["<severity>", "<eventCode><valueName>kind</valueName><value>2</value></eventCode><severity>"]))).toEqual([[], 1]);
      expect(of(AFTER, changed("mx-ends-in-august", ["Aviso de Frente Frío", ""]), changed("mx-cold-front-4717", ["Aviso de Frente Frío", ""]))).toEqual([[], 1]);
    });
    it("nor with a later one elsewhere, or one that doesn't say where", () => {
      expect(of(AFTER, old, changed("mx-cold-front-4717", [/<polygon>[^<]*/, "<polygon>30,-110 31,-110 31,-109 30,-110"]))).toEqual([[], 1]);
      expect(of(AFTER, old, changed("mx-cold-front-4717", [/<polygon>[^<]*<\/polygon>/, ""]))).toEqual([[], 1]);
    });
    it("nor with a later one whose own end can't be, or that was withdrawn", () => {
      const wrong = changed("mx-cold-front-4717", ["2026-12-29T10:00:00", "2026-08-29T10:00:00"]);
      // That one has its own 48 hours still.
      expect(of(AFTER, old, wrong)).toEqual([["mx:avisossmn-frentefrio-4717"], 1]);
      expect(of(AFTER, old, last, { ...last, id: "x", type: "Cancel", about: [last.id.toLowerCase()], warnings: [] })).toEqual([[], 1]);
    });
    it("nor with a later one that ends before the old one was to begin", () => {
      const begins = (time: string) => changed("mx-ends-in-august", ["<effective>2026-12-27T22:00:00", `<effective>${time}`]);
      const LATER = at("2027-01-02T00:00:00Z");
      // The last one ends at 10:00 on Dec 29.
      expect(of(LATER, begins("2026-12-29T10:00:00"), next, last)).toEqual([[], 1]);
      expect(of(LATER, begins("2026-12-29T09:59:00"), next, last)).toEqual([[], 0]);
    });
    it("nor with one sent earlier, though its number is higher", () => {
      expect(of(AFTER, old, changed("mx-cold-front-4717", ["<sent>2026-12-28T22", "<sent>2026-12-27T21"]))).toEqual([[], 1]);
    });
  });
  it("how much of an area lies in another: a border they share is nothing, a hole isn't covered", () => {
    const box = (w: number, s: number, e: number, n: number) => Float32Array.from([w, s, e, s, e, n, w, n, w, s]);
    const a = [[box(0, 0, 2, 2)]];
    expect(shareIn(a, [[box(2, 0, 4, 2)]])).toBe(0);
    expect(shareIn(a, [[box(1, 0, 4, 2)]])).toBeCloseTo(0.5);
    expect(shareIn(a, [[box(1, 0, 4, 2)], [box(1, 0, 3, 2)]])).toBeCloseTo(0.5);
    expect(shareIn(a, [[box(-1, -1, 3, 3), box(0, 0, 1, 2)]])).toBeCloseTo(0.5);
    expect([shareIn(a, []), shareIn([], a)]).toEqual([0, 0]);
  });
  for (const status of ["Test", "Exercise", "Draft", "System"]) it(`shows none marked "${status}"`, () => expect(readCap(file("bw-heat-2").replace("Actual", status), sourceOf("bw")!).warnings).toEqual([]));
  it("shows none that is private, over, or all clear", () => {
    const with_ = (from: string | RegExp, to: string) => readCap(file("bw-heat-2").replace(from, to), sourceOf("bw")!).warnings;
    expect(with_("Public", "Restricted")).toEqual([]);
    expect(with_(">Expected<", ">Past<")).toEqual([]);
    expect(with_(">Prepare<", ">AllClear<")).toEqual([]);
  });
});

describe("a broken or hostile file", () => {
  const bw = sourceOf("bw")!;
  it("a DOCTYPE, tags that don't close, too deep or too many: refused, quickly", () => {
    const began = performance.now();
    const bomb = `<?xml version="1.0"?><!DOCTYPE a [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]><alert>&b;</alert>`;
    for (const xml of [bomb, "", "<", "<alert>", "<alert></info>", "<a>".repeat(100_000), "<alert>" + "<b/>".repeat(100_000) + "</alert>", "<alert><![CDATA[", "<alert><!--", "x".repeat(6_000_000), "<!".repeat(100_000)]) expect(() => readCap(xml, bw)).toThrow();
    expect(performance.now() - began).toBeLessThan(2_000);
  });

  it("an entity the file made up stays as written, and a character nobody has is none", () => {
    expect(readXml("<a>&b; &amp;lt; &#x110000;&#0;&#65;</a>").text).toBe("&b; &lt; A");
  });

  it("HTML and scripts in the words come out as plain words, and no address but the web's", () => {
    const xml = file("bw-heat-2").replace(/<cap:description>/, "<cap:description>&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x onerror=y&gt; Heat ").replace(/<cap:web>[^<]*/, "<cap:web>javascript:alert(1)");
    const [{ warning, words }] = readCap(xml, bw).warnings as [ReturnType<typeof readCap>["warnings"][number]];
    expect(words[0]!.description).toMatch(/^alert\(1\) Heat/);
    expect(warning.url).toBeNull();
  });

  const shaped = (polygon: string) => readCap(file("bw-heat-2").replace(/<cap:polygon>[^<]*/, `<cap:polygon>${polygon}`), bw).warnings[0]!;
  it("a shape that is none, or lies elsewhere, isn't drawn, and that is said", () => {
    for (const p of ["", "-20,22 -21,23", "-20,22 -20,22 -20,22 -20,22", "22,-20 23,-20 23,-21 22,-20", "NaN,1 2,3 4,5", "1e999,1 2,2 3,3"]) expect([p, shaped(p).warning.area, shaped(p).undrawn]).toEqual([p, null, true]);
    // Not closed: the last side is the only thing missing.
    expect(shaped("-20,22 -20,23 -21,23").warning.area).not.toBeNull();
  });

  it("a shape of 100,000 corners takes no longer than a moment", () => {
    const zigzag = Array.from({ length: 100_000 }, (_, i) => `${(-22 + Math.sin(i) * 2).toFixed(4)},${(24 + Math.cos(i * 1.7) * 2).toFixed(4)}`).join(" ");
    const began = performance.now();
    shaped(zigzag);
    expect(performance.now() - began).toBeLessThan(3_000);
  });

  it("a time without its zone is nobody's", () => {
    expect(timeOf("2026-12-28T12:00:00")).toBeNull();
    expect(timeOf("2026-12-28T12:00:00+02:00")).toBe(at("2026-12-28T10:00:00Z"));
    expect(timeOf("2026-13-45T12:00:00Z")).toBeNull();
  });
});
