import { ENOUGH, ENOUGH_ROW, FIRST_DAY, REPORT_KINDS, SIZES, type OutlookRecord, type Share, type Shares } from "@/lib/auto-outlook/record-file";
import { shareForSize } from "@/lib/auto-outlook/words";
import type { Translator } from "@/lib/i18n/core";
import type { DistanceUnit } from "@/lib/weather/units";

export type Version = OutlookRecord["versions"][number];

/** What the test found with the same rules (outlook/README.md), of 100. */
const TEST = { ours: { right: 70, found: 63, hit: 29 }, simple: { right: 65, found: 49, hit: 24 } } as const;
const KIND = { tornado: "Tornadoes", hail: "Large hail", wind: "Damaging wind" } as const;

const hundred = (part: number, all: number) => Math.round((100 * part) / all);

/** "December 24, 2026" */
export const dateText = (day: string, t: Translator) => new Intl.DateTimeFormat(t.locale, { dateStyle: "long", timeZone: "UTC" }).format(Date.parse(`${day}T12:00:00Z`));

/** A table's cell: the number, and in small type under it its range. */
export interface Cell {
  main: string;
  under?: string;
}

const numbers = (s: NonNullable<Share>, t: Translator, digits: number) => {
  const n = (v: number) => (100 * v).toLocaleString(t.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return { n: n(s.is), from: n(s.from), to: n(s.to) };
};
/** "63 (58 to 68)": of 100, with its 90 % range. */
export const shareText = (s: Share, t: Translator): string => (s ? t("{n} ({from} to {to})", numbers(s, t, 0)) : "–");
/** The same for a table, or that there are too few days with areas for it. `digits` for the small ones. */
export function shareCell(of: Shares | null, k: keyof Shares, t: Translator, digits = 0): Cell {
  if (!of) return { main: t("too few yet") };
  const s = of[k];
  if (!s) return { main: "–" };
  const { n, ...range } = numbers(s, t, digits);
  return { main: n, under: `${range.from}–${range.to}` };
}
/** What's left to 100. */
export const rest = (s: Share): Share => s && { is: 1 - s.is, from: 1 - s.to, to: 1 - s.from };

/** What it missed: sentences, the kinds, and the worst days. */
export function missed(v: Version, t: Translator) {
  const s = v.shares!.ours.all!;
  const lines: string[] = [];
  if (s.found) lines.push(t("Of 100 severe reports, {n} were outside every area.", { n: shareText(rest(s.found), t) }));
  if (s.right) lines.push(t("Of 100 areas, {n} had no severe report in their hours.", { n: shareText(rest(s.right), t) }));
  const kinds = REPORT_KINDS.map((k, i) => {
    const [all, found] = v.ours.all.kinds[i]!;
    return { name: t(KIND[k]), value: all < ENOUGH_ROW.reports || v.days.kinds[i]! < ENOUGH_ROW.days ? t("too few reports yet") : t("{n} of 100", { n: hundred(all - found, all) }) };
  });
  const days = v.list
    .map(([day, , areas, , reports, found]) => ({ day, areas, reports, out: reports - found }))
    .filter((d) => d.out > 0)
    .sort((a, b) => b.out - a.out)
    .slice(0, 3)
    .map((d) => ({ name: dateText(d.day, t), value: d.areas ? t("{n} of 100", { n: hundred(d.out, d.reports) }) : t("all of them, no area drawn") }));
  return { lines, kinds, days };
}

/** This outlook and the simple rule, each beside what it had in the test. */
export function compared(v: Version, t: Translator, radius: string): { name: string; cells: Cell[] }[] {
  const { ours, simple } = v.shares!;
  const test = (who: keyof typeof TEST, k: keyof Shares): Cell => ({ main: k === "drawn" ? "–" : String(TEST[who][k]) });
  const row = (name: string, k: keyof Shares, digits = 0) => ({ name, cells: [shareCell(ours.all, k, t, digits), test("ours", k), shareCell(simple.all, k, t, digits), test("simple", k)] });
  return [
    row(t("Areas with a severe report"), "right"),
    row(t("Severe reports inside an area"), "found"),
    row(t("Drawn ground with a report within {distance}", { distance: radius }), "hit"),
    row(t("Ground of the lower 48 states that was drawn"), "drawn", 1),
  ];
}

/** Areas with a report by their size, beside the test. */
export function bySize({ ours: { all: tally }, days }: Version, t: Translator, unit: DistanceUnit): { name: string; cells: Cell[] }[] {
  const size = (km2: number) => (unit === "mi" ? `${(Math.round((km2 * 0.386102) / 100) * 100).toLocaleString(t.locale)}\u00a0mi²` : `${km2.toLocaleString(t.locale)}\u00a0km²`);
  return tally.sizes.map(([all, right], i) => ({
    name: i === 0 ? t("Under {size}", { size: size(SIZES[0]!) }) : i === SIZES.length ? t("{size} or more", { size: size(SIZES.at(-1)!) }) : t("{from} to {to}", { from: size(SIZES[i - 1]!), to: size(SIZES[i]!) }),
    cells: [all.toLocaleString(t.locale), all < ENOUGH_ROW.areas || days.sizes[i]! < ENOUGH_ROW.days ? t("too few yet") : String(hundred(right, all)), String(Math.round(100 * shareForSize(i === SIZES.length ? SIZES.at(-1)! : SIZES[i]! - 1)))].map((main) => ({ main })),
  }));
}

/** What the text said for one place, and what came. */
export const byPlace = ({ ours: { all: tally }, days }: Version): { said: number; was: number }[] => tally.places.filter(([n], i) => n >= ENOUGH_ROW.squares && days.places[i]! >= ENOUGH_ROW.days).map(([n, said, was]) => ({ said: hundred(said, n), was: hundred(was, n) }));

/** The hours the test had, and those between. */
export const byHours = (v: Version, t: Translator): { name: string; cells: Cell[] }[] =>
  (["tested", "between"] as const).map((k) => ({
    name: k === "tested" ? t("Every third hour, as in the test") : t("The hours between, never tested"),
    cells: [shareCell(v.shares!.ours[k], "right", t), shareCell(v.shares!.ours[k], "found", t)],
  }));

const later = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** A day runs into the next one, and is counted three days after that. */
const COUNTED_AFTER = 4;

/** Before there are shares: how many days are in, and when the first numbers can come. Never a share of what's there. */
export function soFar(v: Version | undefined, t: Translator): string[] {
  const missing = ENOUGH.days - (v?.days.full ?? 0);
  const first = later(v?.until ?? later(FIRST_DAY, -1), missing + COUNTED_AFTER);
  const when = missing > 0 ? [t("The first results can come on {day} at the earliest, and later when few areas are drawn.", { day: dateText(first, t) })] : [];
  if (!v) return [t("No day is counted yet: storm reports often come late, so each day is counted three days after it ends."), ...when];
  return [
    t("The results come once there are {days} days with at least {outlooks} outlooks each ({full} so far), {areas} areas, and {withAreas} days with areas. Fewer would say more about luck than about the outlook.", { ...ENOUGH, full: v.days.full }),
    ...when,
  ];
}

/** What everything on the page rests on. */
export function restsOn(v: Version, t: Translator): string {
  const n = (x: number) => x.toLocaleString(t.locale);
  return t("Counted until {day}. Outlooks: {outlooks}. Areas: {areas}. Days: {days}, with areas: {withAreas}.", {
    day: dateText(v.until, t),
    outlooks: n(v.ours.all.outlooks),
    areas: n(v.ours.all.areas[0]),
    days: n(v.days.all),
    withAreas: n(v.days.withAreas),
  });
}

/** The job counts once a day. Without a new count for this long something is wrong with it. */
const OLD_MS = 2 * 86_400_000;
export const oldText = (made: string, now: number, t: Translator): string | null => (made && now - Date.parse(made) > OLD_MS ? t("The last count was on {day}. Newer days are missing.", { day: dateText(made.slice(0, 10), t) }) : null);

export const uncountedText = (days: readonly string[], t: Translator): string | null =>
  days.length ? t("Days that aren't counted because their storm reports couldn't be loaded or read: {days}.", { days: new Intl.ListFormat(t.locale).format(days.map((d) => dateText(d, t))) }) : null;

/** Hours that aren't in the record, and whose fault it was. */
export const gapsText = ({ gaps }: Version, t: Translator): string | null =>
  gaps.data + gaps.ours + gaps.late === 0 ? null : t("Hours missing from the record: {data} because NOAA's data was missing, {ours} because of us, {late} because the outlook went out too late to count. They are never filled in.", { late: gaps.late.toLocaleString(t.locale), data: gaps.data.toLocaleString(t.locale), ours: gaps.ours.toLocaleString(t.locale) });

export const earlierText = (v: Version, t: Translator): string => {
  const span = t("{from} to {to}", { from: dateText(v.since, t), to: dateText(v.until, t) });
  const text = v.shares?.ours.all ? t("{span}: {right} of 100 areas right, {found} of 100 reports found", { span, right: shareText(v.shares.ours.all.right, t), found: shareText(v.shares.ours.all.found, t) }) : t("{span}: too short to say", { span });
  return v.stop ? `${text}. ${t("Failed by the rules on {day}.", { day: dateText(v.stop, t) })}` : text;
};
