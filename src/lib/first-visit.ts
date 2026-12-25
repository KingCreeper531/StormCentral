/**
 * Whether to ask someone where they live. A newcomer sees the weather of a
 * place nobody chose (DEFAULT_LOCATION), so the first screen asks once, over
 * that weather (components/shell/place-question). Pure.
 */
import type { AppLocation } from "@/store/app-store";

/** They named the place themselves, now or on an earlier visit. */
export const choseTheirPlace = (l: Pick<AppLocation, "source"> | undefined) => l?.source === "search" || l?.source === "gps";

/** Nobody chose it: the weather of an example, never to be taken for the reader's own. A link's place is what somebody was sent to see. */
export const isExample = (l: Pick<AppLocation, "source">) => l.source === "default";

/** What somebody has switched on and saved, as far as it's about the place on screen (store/alerts-store). */
interface Watching {
  places: readonly { lat: number; lon: number }[];
  settings: { enabled: boolean; watchCurrent: boolean };
}

/**
 * The place the app starts with is somebody's own after all: they saved it, and never had to look for it. Neither
 * closing the question nor having notifications on says where somebody lives.
 */
export const isTheirsAfterAll = (l: Pick<AppLocation, "source" | "lat" | "lon">, { places }: Pick<Watching, "places">) =>
  isExample(l) && places.some((p) => Math.abs(p.lat - l.lat) < 0.01 && Math.abs(p.lon - l.lon) < 0.01);

/**
 * Whether somebody had the example's warnings sent when a version that says it's an example first read their settings:
 * for them they go on (`exampleWatched`, store/app-store). Most live elsewhere, but an update mustn't take warnings away
 * from anybody. `rules`: custom alerts can be for it too.
 */
export const wasWatched = (l: Pick<AppLocation, "source">, { settings, rules }: Pick<Watching, "settings"> & { rules: readonly { placeId: string; enabled: boolean }[] }) =>
  isExample(l) && settings.enabled && (settings.watchCurrent || rules.some((r) => r.enabled && r.placeId === "current"));

/** They want to be told of the place they selected, and there's none but the example, whose warnings aren't sent to them. */
export const watchesNowhere = (l: Pick<AppLocation, "source">, { places, settings }: Watching, exampleWatched: boolean) => isExample(l) && !exampleWatched && settings.watchCurrent && !places.length;

/** Whether the settings as they lie in storage say that notifications are on and there's no place but the example: then the question for one will be asked. */
export function mayNeedPlace(app: string | null, alerts: string | null): boolean {
  try {
    const place = app && (JSON.parse(app) as { state?: { location?: Pick<AppLocation, "source"> } }).state?.location;
    return !!alerts && (!place || isExample(place)) && (JSON.parse(alerts) as { state?: Partial<Watching> }).state?.settings?.enabled === true;
  } catch {
    return false;
  }
}

const same = (a: number, b: number) => Math.abs(a - b) < 1e-4;

/**
 * Whether the address opened a place: then somebody was sent there, and
 * nothing stands in front of what they came to see. The app writes the place
 * on screen into the address too (use-url-sync), so for someone who was here
 * before, the place that nobody chose doesn't count.
 */
export function linkedPlace(search: string, nobodys: { lat: number; lon: number }, beenHere: boolean): boolean {
  const sp = new URLSearchParams(search);
  const [lat, lon] = ["lat", "lon"].map((k) => (sp.get(k) ? Number(sp.get(k)) : NaN)) as [number, number];
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return false;
  return !(beenHere && same(lat, nobodys.lat) && same(lon, nobodys.lon));
}

/** Ask while the place on screen isn't one they chose, unless they answered (or closed the question) before, or came by a link to a place. */
export const askForPlace = ({ location, asked, linked }: { location: Pick<AppLocation, "source">; asked: boolean; linked: boolean }) => !asked && !linked && !choseTheirPlace(location);

/**
 * What says whether there's a warning, for the elements that do: the question never lies over one of these. `FIXED`:
 * one that stands at the foot of the screen instead of scrolling with the page (the sheet on Radar).
 */
export const WARNING_LINE = { "data-warning-line": "" } as const;
export const FIXED_WARNING_LINE = { "data-warning-line": "fixed" } as const;

/** From the left of the screen, in px. */
interface Span {
  left: number;
  right: number;
}
const meets = (a: Span, b: Span) => a.left < b.right && a.right > b.left;

/** Where a warning line is on the screen now, in px from its top; `scrolled`: how far the page has moved it up. */
export interface WarningLine extends Span {
  top: number;
  bottom: number;
  scrolled: number;
  fixed: boolean;
}

/** Between the question and what it stands on or under. */
const GAP = 12;

/**
 * How the question is shown so that it covers no warning line: whole, when all of them are above it before anything is
 * scrolled (then none comes under it later either); else as a low bar, and that not while a line passes behind it.
 * `foot` is the lowest it may reach, `bottom` where it ends: above a sheet that has the line.
 */
export function roomForQuestion({ whole, bar, foot, lines }: { whole: Span & { height: number }; bar: Span & { height: number }; foot: number; lines: readonly WarningLine[] }): { as: "whole" | "bar"; shown: boolean; bottom: number } {
  const bottom = Math.min(foot, ...lines.filter((l) => l.fixed && meets(l, whole)).map((l) => l.top - GAP));
  const rest = lines.filter((l) => !l.fixed);
  if (rest.every((l) => !meets(l, whole) || l.bottom + l.scrolled <= bottom - whole.height)) return { as: "whole", shown: true, bottom };
  return { as: "bar", shown: rest.every((l) => !meets(l, bar) || l.bottom <= bottom - bar.height || l.top >= bottom), bottom };
}
