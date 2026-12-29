/**
 * One file of the Japan Meteorological Agency (its own XML, not CAP): how things stand for one kind of danger in the area
 * of one of its offices. Each new one stands in place of the one before, whole; there are no end times. No requests here.
 *
 * https://xml.kishou.go.jp/tec_material.html. Since May 28, 2026 there's a kind of file for each danger (VPWW55 to 61),
 * and only these know the fourth level, 危険警報.
 */
import type { Danger, Level } from "./types";
import { kids, readXml, textOf, type Node } from "./xml";

/** The largest real one so far had 80 KB. */
export const JMA_MOST = 1_000_000;
/** The warnings are given for these, the smallest it has: cities, towns, or parts of them. */
const BY_TOWN = "気象警報・注意報（市町村等）";
const NONE = "発表警報・注意報はなし";
const OVER = "解除";

export interface JmaWarning {
  /** 雷注意報 */
  name: string;
  /** What comes with it, or how: 竜巻, ひょう. */
  notes: string[];
  areas: { code: string; name: string }[];
}
export interface JmaReport {
  /** Neither a drill nor a test. */
  real: boolean;
  /** It takes the last one back. */
  withdraws: boolean;
  /** Epoch ms. */
  sent: number;
  title: string;
  /** Its own sentence about all of it. */
  text: string;
  warnings: JmaWarning[];
}

const at = (node: Node | undefined, ...tags: string[]) => tags.reduce<Node | undefined>((n, tag) => n && kids(n, tag)[0], node);

/** Throws for one that isn't as we know them: then nobody knows what it says. */
export function readJma(xml: string): JmaReport {
  const report = readXml(xml);
  const [control, head, body] = [at(report, "Control"), at(report, "Head"), at(report, "Body")];
  if (report.tag !== "Report" || !control || !head) throw new Error("not a report");
  const [status, type] = [textOf(control, "Status"), textOf(head, "InfoType")];
  if (!["通常", "訓練", "試験"].includes(status)) throw new Error(`status "${status}"`);
  if (!["発表", "訂正", "遅延", "取消"].includes(type)) throw new Error(`type "${type}"`);
  const sent = Date.parse(textOf(head, "ReportDateTime"));
  if (!Number.isFinite(sent)) throw new Error("no time");
  const out: JmaReport = { real: status === "通常", withdraws: type === "取消", sent, title: textOf(head, "Title"), text: textOf(at(head, "Headline") ?? head, "Text"), warnings: [] };
  if (!out.real || out.withdraws) return out;

  const towns = kids(body ?? report, "Warning").filter((w) => /type\s*=\s*"([^"]*)"/.exec(w.attrs ?? "")?.[1] === BY_TOWN);
  if (towns.length !== 1) throw new Error(`${towns.length} lists of towns`);
  const items = kids(towns[0]!, "Item");
  if (!items.length) throw new Error("no towns");
  const groups = new Map<string, JmaWarning>();
  for (const item of items) {
    const area = at(item, "Area");
    const code = area ? textOf(area, "Code") : "";
    const what = kids(item, "Kind");
    if (!/^\d{7}$/.test(code) || !what.length) throw new Error("a town without a number, or without a word");
    for (const kind of what) {
      const [name, now] = [textOf(kind, "Name"), textOf(kind, "Status")];
      if (now === OVER || (!name && now === NONE)) continue;
      // Whatever else it says of a warning ("継続", "警報から注意報"), that one is on.
      if (!name || !now) throw new Error("a kind without a name");
      const notes = kids(at(kind, "Addition") ?? { ...kind, kids: [] }, "Note").map((n) => n.text.trim());
      const key = JSON.stringify([name, notes]);
      const group = groups.get(key) ?? { name, notes, areas: [] };
      groups.set(key, group);
      group.areas.push({ code, name: textOf(area!, "Name") });
    }
  }
  out.warnings = [...groups.values()];
  return out;
}

/** Its colors, from its own page for other languages (https://www.data.jma.go.jp/multi/warn/index.html). The names have the level in them. */
const LEVELS: readonly [RegExp, Level][] = [
  [/特別警報$/, { word: "", color: "#0c000c", step: 4 }],
  [/危険警報$/, { word: "", color: "#aa00aa", step: 3 }],
  [/警報$/, { word: "", color: "#ff2800", step: 2 }],
  [/注意報$/, { word: "", color: "#f2e700", step: 1 }],
];
export const jmaLevel = (name: string): Level | null => LEVELS.find(([re]) => re.test(name))?.[1] ?? null;

const DANGERS: readonly [RegExp, Danger][] = [
  [/土砂/, "landslide"], [/高潮/, "storm-surge"], [/大雨/, "rain"], [/洪水|氾濫/, "flood"], [/雪崩|なだれ/, "avalanche"], [/着雪|大雪|風雪|暴風雪/, "snow"], [/着氷/, "ice"], [/暴風|強風/, "wind"], [/波浪/, "waves"], [/雷/, "thunderstorm"],
  [/濃霧/, "fog"], [/低温|霜/, "cold"],
];
export const jmaDanger = (name: string): Danger => DANGERS.find(([re]) => re.test(name))?.[1] ?? "other";

/**
 * What it calls them itself in English and Spanish: its dictionary of 14 languages
 * (https://www.data.jma.go.jp/developer/multilingual.html, as of November 12, 2026). Not a word of it is ours, so nothing is
 * added for a name it doesn't have: that one stays Japanese.
 */
const NAMES: Record<string, readonly [en: string, es: string]> = {
  暴風特別警報: ["Storm Emergency Warning", "Alerta especial de tormenta"],
  暴風雪特別警報: ["Snowstorm Emergency Warning", "Alerta especial de tormenta de nieve"],
  大雪特別警報: ["Heavy Snow Emergency Warning", "Alerta especial de nieve densa"],
  波浪特別警報: ["High Wave Emergency Warning", "Alerta especial por oleaje fuerte"],
  レベル５氾濫特別警報: ["Level 5 Emergency Warning (Flood)", "Alerta especial de nivel 5 (desbordamiento)"],
  レベル５土砂災害特別警報: ["Level 5 Emergency Warning (Landslide)", "Alerta especial de nivel 5 (desastre por deslizamiento de tierra)"],
  レベル５大雨特別警報: ["Level 5 Emergency Warning (Heavy Rain)", "Alerta especial de nivel 5 (fuertes lluvias)"],
  レベル５高潮特別警報: ["Level 5 Emergency Warning (Storm Surge)", "Alerta especial de nivel 5 (marejada)"],
  レベル４氾濫危険警報: ["Level 4 Urgent Warning (Flood)", "Alerta urgente de nivel 4 (desbordamiento)"],
  // (The dictionary has its Spanish words in another order, which gives no sense.)
  レベル４土砂災害危険警報: ["Level 4 Urgent Warning (Landslide)", "Alerta urgente de nivel 4 (desastre por deslizamiento de tierra)"],
  レベル４大雨危険警報: ["Level 4 Urgent Warning (Heavy Rain)", "Alerta urgente de nivel 4 (lluvia torrencial)"],
  レベル４高潮危険警報: ["Level 4 Urgent Warning (Storm Surge)", "Alerta urgente de nivel 4 (marejada)"],
  レベル３氾濫警報: ["Level 3 Warning (Flood)", "Alerta de nivel 3 (desbordamiento)"],
  レベル３土砂災害警報: ["Level 3 Warning (Landslide)", "Alerta de nivel 3 (desastre por deslizamiento de tierra)"],
  レベル３大雨警報: ["Level 3 Warning (Heavy Rain)", "Alerta de nivel 3 (lluvia torrencial)"],
  レベル３高潮警報: ["Level 3 Warning (Storm Surge)", "Alerta de nivel 3 (marejada)"],
  レベル２氾濫注意報: ["Level 2 Advisory (Flood)", "Advertencia de nivel 2 (desbordamiento)"],
  レベル２土砂災害注意報: ["Level 2 Advisory (Landslide)", "Advertencia de nivel 2 (desastre por deslizamiento de tierra)"],
  レベル２大雨注意報: ["Level 2 Advisory (Heavy Rain)", "Advertencia de nivel 2 (lluvia torrencial)"],
  レベル２高潮注意報: ["Level 2 Advisory (Storm Surge)", "Advertencia de nivel 2 (marejada)"],
  暴風警報: ["Storm Warning", "Alerta de tormenta"],
  暴風雪警報: ["Snowstorm Warning", "Alerta de tormenta de nieve"],
  大雪警報: ["Heavy Snow Warning", "Alerta de una fuerte nevada"],
  波浪警報: ["High Wave Warning", "Alerta de oleaje fuerte"],
  強風注意報: ["Gale Advisory", "Advertencia de vendaval"],
  風雪注意報: ["Gale and Snow Advisory", "Advertencia de vendaval y nevada"],
  大雪注意報: ["Heavy Snow Advisory", "Advertencia de una fuerte nevada"],
  波浪注意報: ["High Wave Advisory", "Advertencia de oleaje fuerte"],
  雷注意報: ["Thunderstorm Advisory", "Advertencia de tormenta eléctrica"],
  融雪注意報: ["Snow Melting Advisory", "Advertencia de derretimiento de nieve"],
  濃霧注意報: ["Dense Fog Advisory", "Advertencia de neblina densa"],
  乾燥注意報: ["Dry Air Advisory", "Advertencia de aire muy seco"],
  なだれ注意報: ["Avalanche Advisory", "Advertencia de avalancha"],
  低温注意報: ["Low Temperature Advisory", "Advertencia de baja temperatura"],
  霜注意報: ["Frost Advisory", "Advertencia de escarcha (helada)"],
  着氷注意報: ["Ice Accretion Advisory", "Advertencia de helada"],
  着雪注意報: ["Snow Accretion Advisory", "Advertencia de acumulación de nieve"],
};
const NOTES: Record<string, readonly [en: string, es: string]> = {
  竜巻: ["Tornado", "Tornado"],
  ひょう: ["Hail", "Granizo"],
  // ("Damaging wins", it says.)
  突風: ["Damaging winds", "Ráfagas de viento"],
  水道凍結: ["Water pipe freezing", "Congelación de las tuberías y ductos de agua"],
  路面凍結: ["Road icing", "Congelación de las carreteras"],
  降雪による交通障害: ["Traffic disruption caused by heavy snow", "Perturbaciones del tráfico debido a las fuertes nevadas"],
  うねり: ["Sea swell", "Marejada"],
};
/** In its languages, Japanese first; a language is only there with all of it. */
export function jmaWords({ name, notes }: Pick<JmaWarning, "name" | "notes">): { lang: string; event: string; notes: string }[] {
  const [names, more] = [NAMES[name], notes.map((n) => NOTES[n])];
  return [
    { lang: "ja", event: name, notes: notes.join("、") },
    // A note it has no word for is told to be there, in Japanese.
    ...(names ? (["en", "es"] as const).map((lang, i) => ({ lang, event: names[i]!, notes: more.map((m, n) => m?.[i] ?? notes[n]).join(". ") })) : []),
  ];
}
