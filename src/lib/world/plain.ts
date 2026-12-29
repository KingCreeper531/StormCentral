/**
 * Services with a plain list of their own in JSON and no shapes: Hong Kong's and Malaysia's. Whatever isn't as we know it
 * throws, or counts as unread. No requests here.
 */
import type { Out } from "./in-effect";
import type { WorldSource } from "./sources";
import type { Danger, IssuerWords, Level } from "./types";

export interface PlainRead {
  out: Out[];
  unread: number;
  /** Epoch ms. */
  newestAt: number | null;
}
type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row => typeof v === "object" && v !== null && !Array.isArray(v);
const say = (v: unknown, most = 20_000) => (typeof v === "string" ? v.trim().slice(0, most) : "");
const at = (v: unknown, zone = "") => Date.parse(say(v, 40) + zone);
const ROWS_MOST = 200;

/** What both have: no codes for how bad or sure, no shape. */
function plain(source: WorldSource, id: string, danger: Danger, level: Level | null, sent: number, begins: number | null, ends: number | null, words: IssuerWords[]): Out {
  return {
    warning: {
      id: `${source.id}:${id}`,
      source: source.id,
      danger,
      level,
      ...(source.leadsFrom && level && level.step >= source.leadsFrom && { leads: true as const }),
      severity: "Unknown",
      urgency: "Unknown",
      certainty: "Unknown",
      asks: [],
      sent: new Date(sent).toISOString(),
      begins: begins !== null && begins > sent ? new Date(begins).toISOString() : null,
      ends: ends === null ? null : new Date(ends).toISOString(),
      where: [],
      area: null,
      names: Object.fromEntries(words.map((w) => [w.lang, w.event])),
      url: null,
    },
    exact: [],
    words,
  };
}

/** By the first part of its code. */
const HONG_KONG: Record<string, Danger> = {
  WFIRE: "fire", WFROST: "cold", WHOT: "heat", WCOLD: "cold", WMSGNL: "wind", WRAIN: "rain", WFNTSA: "flood", WL: "landslide", WTCSGNL: "cyclone", WTCPRE8: "cyclone", WTMW: "tsunami", WTS: "thunderstorm",
};
/** Its rain and fire signals are named by colors. From signal No. 8 on everybody goes home; the signals themselves are black. */
const SIGNALS: Record<string, Level> = {
  WFIREY: { word: "", color: "#ffeb3b", step: 1 },
  WRAINA: { word: "", color: "#ffc107", step: 1 },
  WFIRER: { word: "", color: "#e53935", step: 2 },
  WRAINR: { word: "", color: "#e53935", step: 2 },
  ...Object.fromEntries(["WRAINB", "TC8NE", "TC8SE", "TC8NW", "TC8SW", "TC9", "TC10"].map((c) => [c, { word: "", color: "#000000", step: 3 }])),
};

/**
 * Hong Kong's, from four answers: which are out (`warnsum`) and what they say (`warningInfo`), in English and in Chinese.
 * https://data.weather.gov.hk/weatherAPI/doc/HKO_Open_Data_API_Documentation.pdf
 */
export function readHongKong([sumEn, sumZh, infoEn, infoZh]: readonly unknown[], source: WorldSource, now: number): PlainRead {
  // Nothing out is `{}` in both.
  if (![sumEn, sumZh, infoEn, infoZh].every(isRow)) throw new Error("not a list");
  const texts = (info: unknown) => {
    const details = (info as Row).details ?? [];
    if (!Array.isArray(details) || details.length > ROWS_MOST || !details.every(isRow)) throw new Error("not a list");
    return new Map(details.map((d) => [say(d.warningStatementCode, 40), { text: (Array.isArray(d.contents) ? d.contents : []).map((c) => say(c)).join("\n\n"), sent: at(d.updateTime) }]));
  };
  const [en, zh] = [texts(infoEn), texts(infoZh)];
  const rows = { ...(sumEn as Row) };
  // The announcement that signal No. 8 comes within two hours stands only among the texts.
  const soon = en.get("WTCPRE8");
  if (soon) rows.WTCPRE8 = { name: "Pre-no.8 Special Announcement", code: "WTCPRE8", actionCode: "ISSUE", issueTime: new Date(soon.sent || now).toISOString() };
  const out: Out[] = [];
  let unread = 0;
  let newestAt: number | null = null;
  for (const [key, row] of Object.entries(rows).slice(0, ROWS_MOST)) {
    const [sent, name, code] = isRow(row) ? [at(row.issueTime), say(row.name, 200), say(row.code, 40)] : [NaN, "", ""];
    if (!isRow(row) || !Number.isFinite(sent) || !name || !code || !/^(ISSUE|REISSUE|CANCEL|EXTEND|UPDATE)$/.test(say(row.actionCode))) {
      unread++;
      continue;
    }
    newestAt = Math.max(newestAt ?? 0, sent, at(row.updateTime) || 0);
    const ends = row.expireTime ? at(row.expireTime) : null;
    if (row.actionCode === "CANCEL" || code === "CANCEL" || (ends !== null && ends <= now)) continue;
    const called = (r: unknown) => (isRow(r) ? [say(r.name, 200), say(r.type, 200)].filter(Boolean).join(": ") : "");
    const other = called((sumZh as Row)[key]);
    const words = (lang: string, event: string, text = "") => ({ lang, event, headline: event, description: text, instruction: null });
    out.push(plain(source, `${code}_${sent}`, HONG_KONG[key] ?? "other", SIGNALS[code] ?? null, sent, null, Number.isFinite(ends) ? ends : null, [words("en", called(row), en.get(key)?.text), ...(other ? [words("zh-Hant", other, zh.get(key)?.text)] : [])]));
  }
  return { out, unread, newestAt };
}

const MALAYSIA: readonly [RegExp, Danger][] = [
  [/thunderstorm/i, "thunderstorm"], [/rain/i, "rain"], [/seas?\b|wave/i, "waves"], [/wind/i, "wind"], [/tsunami/i, "tsunami"], [/cyclone|typhoon|tropical/i, "cyclone"], [/hot weather|heat/i, "heat"], [/flood/i, "flood"],
];
/** Malaysia's: https://developer.data.gov.my/realtime-api/weather. Its times are Malaysia's own (UTC+8, all year), without saying so. */
export function readMalaysia([list]: readonly unknown[], source: WorldSource, now: number): PlainRead {
  if (!Array.isArray(list) || !list.length || list.length > ROWS_MOST) throw new Error("not a list");
  const out: Out[] = [];
  let unread = 0;
  let newestAt: number | null = null;
  for (const row of list as unknown[]) {
    const issue = isRow(row) && isRow(row.warning_issue) ? row.warning_issue : {};
    const [sent, title] = [at(issue.issued, "+08:00"), say(issue.title_en, 200)];
    if (!isRow(row) || !Number.isFinite(sent) || !title) {
      unread++;
      continue;
    }
    newestAt = Math.max(newestAt ?? 0, sent);
    // That there's nothing to say, which it says anew each time.
    if (/^no advisory$/i.test(title) && row.valid_from == null && row.valid_to == null) continue;
    const [begins, ends] = [at(row.valid_from, "+08:00"), at(row.valid_to, "+08:00")];
    if (!Number.isFinite(begins) || !Number.isFinite(ends) || ends <= begins) {
      unread++;
      continue;
    }
    if (ends <= now) continue;
    const words = (["en", "bm"] as const).flatMap((l): IssuerWords[] => {
      const event = say(row[`heading_${l}`], 200) || say(issue[`title_${l}`], 200);
      return event ? [{ lang: l === "bm" ? "ms" : l, event, headline: event, description: say(row[`text_${l}`]), instruction: say(row[`instruction_${l}`]) || null }] : [];
    });
    out.push(plain(source, `${title.replace(/\W+/g, "-")}_${begins}_${sent}`, MALAYSIA.find(([re]) => re.test(title))?.[1] ?? "other", null, sent, begins, ends, words));
  }
  return { out, unread, newestAt };
}
