import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { jmaDanger, jmaLevel, jmaWords, readJma } from "./jma";

/** Real files of Dec 25 and 28, 2026, with fewer places. */
const file = (name: string) => readFileSync(path.join(import.meta.dirname, "fixtures", `jp-${name}.xml`), "utf8");

describe("a file of Japan's", () => {
  it("says for each town what holds there, and what comes with it", () => {
    const r = readJma(file("thunder-snow"));
    expect(r).toMatchObject({ real: true, withdraws: false, sent: Date.parse("2026-12-28T21:03:00Z") });
    expect(r.text).toContain("着雪に注意");
    expect(r.warnings.map((w) => [w.name, w.notes, w.areas.map((a) => a.name)])).toEqual([
      ["雷注意報", ["竜巻", "ひょう"], ["福井市", "敦賀市", "小浜市", "大野市"]],
      ["着雪注意報", [], ["大野市"]],
    ]);
  });
  it("one that ends all of it warns of nothing", () => expect(readJma(file("storm-surge-over")).warnings).toEqual([]));
  it("a drill, a test and one taken back never warn", () => {
    const xml = file("storm-surge-level-4");
    expect(readJma(xml).warnings[0]!.name).toBe("レベル４高潮危険警報");
    for (const s of ["訓練", "試験"]) expect(readJma(xml.replace("<Status>通常<", `<Status>${s}<`))).toMatchObject({ real: false, warnings: [] });
    expect(readJma(xml.replace("<InfoType>発表<", "<InfoType>取消<"))).toMatchObject({ withdraws: true, warnings: [] });
  });
  it("what isn't as we know it is no empty list", () => {
    const xml = file("storm-surge-level-4");
    for (const bad of [
      xml.replace("<Status>通常<", "<Status>何か<"), xml.replace("<InfoType>発表<", "<InfoType>何か<"), xml.replace("（市町村等）", "（その他）"), xml.replace(/<Item>[^]*<\/Item>/, ""), xml.slice(0, 1500), xml.replace(/<Name>レベル４高潮危険警報<\/Name>/, ""),
      xml.replace(/<ReportDateTime>.*?<\/ReportDateTime>/, ""), "<html></html>",
    ])
      expect(() => readJma(bad)).toThrow();
  });
});

describe("its words", () => {
  it("have its own level and color: a danger warning is no warning, and an advisory neither", () =>
    expect(["暴風特別警報", "レベル４高潮危険警報", "波浪警報", "雷注意報", "何か"].map((n) => jmaLevel(n)?.step ?? null)).toEqual([4, 3, 2, 1, null]));
  it("tell the danger", () => expect(["レベル３大雨警報", "大雪警報", "暴風雪警報", "着氷注意報", "レベル２土砂災害注意報", "乾燥注意報"].map(jmaDanger)).toEqual(["rain", "snow", "snow", "ice", "landslide", "other"]));
  it("are its own in English and Spanish, and stay Japanese where its dictionary has none", () => {
    expect(jmaWords({ name: "雷注意報", notes: ["竜巻", "ひょう"] })).toEqual([
      { lang: "ja", event: "雷注意報", notes: "竜巻、ひょう" },
      { lang: "en", event: "Thunderstorm Advisory", notes: "Tornado. Hail" },
      { lang: "es", event: "Advertencia de tormenta eléctrica", notes: "Tornado. Granizo" },
    ]);
    expect(jmaWords({ name: "新注意報", notes: [] }).map((w) => w.lang)).toEqual(["ja"]);
  });
});
