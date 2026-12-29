"use client";

import type { PlaceZone } from "@/lib/clock";
import { X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useFocusAfter } from "@/hooks/use-focus-after";
import { useFormat } from "@/hooks/use-format";
import { useMagnitude } from "@/hooks/use-magnitude";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { compassWord } from "@/lib/geo";
import { hailGrows, hailReported } from "@/lib/hail-reported";
import type { StormCell } from "@/lib/feeds/storm-cells";
import { cellEta, cellHeading, cellSeverity } from "@/lib/feeds/cell-path";
import { CELL_OLD_MS, MESO_RANK } from "@/lib/feeds/cell-track";
import { HAIL_RANGE_KM, hailUnseen } from "@/lib/feeds/hail-unseen";
import { reportTitle, type ReportGroup } from "@/lib/feeds/report-words";
import { placeName, REPORT_GROUPS, reportCounty, reportGroup, reportRegion, sourceLabel } from "@/lib/feeds/report-words-more";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { bearingDeg, haversineKm, type LatLon } from "@/lib/geo";
import type { WeatherAlert } from "@/lib/api/types";
import { maybeSoon, MINUTES_HOLD } from "@/lib/only-rain";
import { placeInSentence, whole } from "@/lib/opening";
import { radarSite, radarTown } from "@/lib/radar/site-utils";
import { ANOTHER_NOTE, anotherCanFollow, COURSE_NOTE, courseUnder, courseWords, stormCourse, type AtStorm, type Warned } from "@/lib/storm-course";
import { listedCells, NEAR_LIST_KM, type ListedCell, type StormOrder } from "@/lib/storm-list";
import { cellOnlyRain, fallsHere, stormsNear, stormsNearWords } from "@/lib/storms-near";
import { timeAgo } from "@/lib/time";
import { TVS_FAR_KM, TVS_NEAR_KM, TVS_TITLE, tvsCells } from "@/lib/tvs-marks";
import { TVS_CAUTION, TVS_MEANING, TVS_SMALL_MEANING, TVS_WARNED, TVS_WHY_SMALL, tvsNear } from "@/lib/tvs-words";
import { cn } from "@/lib/utils";
import { atSide } from "@/lib/weather/say-time";
import { KT_TO_MS } from "@/lib/weather/units";
import { clockIn, untilIn } from "@/lib/weather/view";
import { LSR_SINCE } from "@/lib/nearby-reports";
import { CELL_COLORS, CELL_LEVEL_LABEL } from "../map/layers/storm-cells-layer";
import { TvsIcon } from "../map/layers/mark-icons";
import { TvsSign } from "../map/layers/tvs-sign";
import { REPORT_COLORS, REPORT_GROUP_COLORS } from "../map/layers/storm-reports-layer";
import { Button, IconButton } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Segmented } from "../ui/segmented";
import { useWeatherHere } from "./reading-line";
import { HazardSwatch } from "./alert-list";

const NO_CELLS: readonly StormCell[] = [];
const NO_WARNINGS: readonly WeatherAlert[] = [];

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const GROUP_LABEL: Record<ReportGroup, string> = { tornado: "Tornado", hail: "Hail", wind: "Wind", flood: "Flood", other: "Other" };

function Fact({ label, tech, note, children }: { label: string; /** What the radar calls it, for who knows that. */ tech?: string | false | null; /** What to know about it. */ note?: string | null; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 text-lg leading-6 font-medium break-words text-ink tabular">
        {children}
        {tech && <span className="block text-xs leading-4 font-normal text-ink-2">{tech}</span>}
        {note && <span className="mt-1 block text-xs leading-[1.125rem] font-normal text-ink-2">{note}</span>}
      </dd>
    </div>
  );
}

function Title({ color, mark, title, sub, onClose, closeLabel }: { color: string; /** In place of the colour: the sign the map shows. */ mark?: React.ReactNode; title: string; sub: string; onClose?: () => void; closeLabel: string }) {
  return (
    <div className="flex items-start gap-3">
      {mark ?? <HazardSwatch color={color} className="mt-2" />}
      <div className="min-w-0 flex-1">
        <h3 className="text-base leading-6 font-semibold text-ink">{title}</h3>
        <p className="text-xs text-ink-3 tabular">{sub}</p>
      </div>
      {onClose && (
        <IconButton label={closeLabel} size="sm" onClick={onClose} className="-mt-1 -mr-2">
          <X className="size-4" aria-hidden />
        </IconButton>
      )}
    </div>
  );
}

/** One NWS local storm report. Unstyled container, like `AlertDetail`. */
export function StormReportDetail({
  report: r,
  now,
  timeZone,
  onClose,
  hideTitle = false,
  className,
}: {
  report: StormReport;
  now: number;
  timeZone: PlaceZone;
  onClose?: () => void;
  hideTitle?: boolean;
  className?: string;
}) {
  const t = useT();
  const magnitude = useMagnitude()(r);
  const county = reportCounty(r.county);
  const where = [placeName(r.place), county && t("{county} County", { county }), reportRegion(r.state, t)].filter(Boolean).join(", ");
  return (
    <div className={cn("min-w-0 space-y-4", className)}>
      {!hideTitle && (
        <Title
          color={REPORT_COLORS[r.kind]}
          title={t(reportTitle(r.typeText))}
          sub={`${clockIn(timeZone, r.time, t.locale)}, ${timeAgo(Date.parse(r.time), now, t)}`}
          onClose={onClose}
          closeLabel={t("Close report")}
        />
      )}
      <dl className="grid grid-cols-2 gap-x-4 max-[17rem]:grid-cols-1 gap-y-3">
        {magnitude && <Fact label={r.measured ? t("Measured") : r.measured === false ? t("Estimated") : t("Magnitude")}>{magnitude}</Fact>}
        <Fact label={t("Time")}>{clockIn(timeZone, r.time, t.locale)}</Fact>
        <div className="col-span-full">
          <Fact label={t("Location")}>{where || "—"}</Fact>
        </div>
        {r.source && <Fact label={t("Source")}>{t(sourceLabel(r.source))}</Fact>}
        {r.wfo && <Fact label={t("NWS office")}>{r.wfo}</Fact>}
      </dl>
      {r.remark && <p className="text-sm leading-6 text-ink-2">{r.remark}</p>}
      <p className="label">{t("Preliminary NWS local storm report via Iowa Environmental Mesonet")}</p>
    </div>
  );
}

/** Farther than this from the person's place, a storm's distance from there says nothing about where it is. */
const FAR_FROM_PLACE_KM = 500;

/**
 * Where the radar found a storm, from the person's place: "8 mi southwest of Culbertson at 5:32 PM". With the time, as
 * storm tracking says where our estimate has it now. One far away is told from the radar's town: "40 mi south of Kohala, HI".
 */
function useWhere(location: LatLon & { name: string }, timeZone: PlaceZone, now: number) {
  const fmt = useFormat();
  const t = useT();
  const own = placeInSentence(location.name);
  return (p: LatLon & { time: string; radar: string }) => {
    const site = haversineKm(location, p) > FAR_FROM_PLACE_KM ? radarSite(p.radar) : undefined;
    const from = site ?? location;
    const place = site ? `${site.place}, ${site.state}` : own;
    const vars = { time: untilIn(timeZone, p.time, now, t), distance: fmt.distanceKm(haversineKm(from, p)), side: atSide(t(compassWord(bearingDeg(from, p))), t) };
    return place ? t("{distance} {side} of {place} at {time}", { ...vars, place }) : t("{distance} {side} of your place at {time}", vars);
  };
}

const minutes = (eta: number) => Math.max(1, Math.round(eta));

/**
 * Where a tornado is, seen from the triangle: that stands at the middle of the storm, as the radar last saw it. Counted
 * on 44 tornado days of 2022 to 2025 (some 600 tornadoes, NOAA's tracks): 5 miles away in the middle, more than 2 in 9
 * of 10, to the right of the storm's way in 3 of 4 or more. Not "behind", though it was behind in 8 of 10 at the
 * moment of the scan: the storm moves on under a triangle that stands still, and after 9 minutes it was in 1 of 4.
 * Only tornadoes that had a TVS near them are in it; many never have one. In 1 of 5 it was not on the right, so the
 * sentence ends with the warned area: nobody is safe for being beside the mark or on its other side.
 * For a TVS only; the archive has too few of the other kind.
 */
const TVS_WHERE = "If there is a tornado, it usually isn't at this mark but about {distance} from it, most often to the right of the way the storm moves.";
const TVS_AREA = "In a warning, the whole warned area counts.";
const TVS_AREA_WARNED = "The whole warned area counts.";
const TVS_WHERE_KM = 8;

/** `pale`: its triangle on the map is small (lib/tvs-warned). */
type Drawn = StormCell & { pale?: boolean };

/** What a radar-detected rotation is, how sure it is this far from the radar, and the other radars' detections right around it. */
function Rotation({ cell: c, calm, warned, others, timeZone, onSelect }: { cell: Drawn & { tvs: "TVS" | "ETVS" }; calm: boolean; /** One holds at the storm or for the place. */ warned: boolean; others: readonly Drawn[]; timeZone: PlaceZone; onSelect?: (c: StormCell) => void }) {
  const fmt = useFormat();
  const t = useT();
  const near = tvsNear(c, tvsCells(others));
  // It calms, so not under an official warning, nor where nobody knows of one.
  const why = c.pale && calm && !warned;
  return (
    <div className="space-y-2 text-sm leading-[1.375rem] text-ink">
      <p>
        {t(TVS_MEANING[c.tvs])} {!why && t(calm ? TVS_CAUTION : TVS_WARNED)}
      </p>
      {why && (
        <p>
          <strong className="font-semibold">{t(TVS_WHY_SMALL)}</strong> {t(TVS_SMALL_MEANING)}
        </p>
      )}
      {c.tvs === "TVS" && <p>{t(TVS_WHERE, { distance: fmt.distanceKm(TVS_WHERE_KM).replace(/[.,]0/, "") })} {t(warned ? TVS_AREA_WARNED : TVS_AREA)}</p>}
      {c.rangeKm != null && (
        <p className="text-ink-2">
          {t("It's {distance} from the {radar} radar.", { distance: fmt.distanceKm(c.rangeKm), radar: radarTown(c.radar) })}
          {c.rangeKm > TVS_FAR_KM && ` ${t("That far away the beam passes high over the ground, so the detection is less sure.")}`}
        </p>
      )}
      {near.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <h4 className="label">{t("Other detections within {distance}", { distance: fmt.distanceKm(TVS_NEAR_KM) })}</h4>
          <ul className="space-y-1.5">
            {near.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  disabled={!onSelect}
                  onClick={() => onSelect?.(o)}
                  className="flex min-h-10 w-full items-center gap-2.5 rounded-[var(--radius-control)] border border-line-strong px-3 py-1.5 text-left text-[0.8125rem] leading-[1.125rem] text-ink transition-colors enabled:hover:bg-surface-2 pointer-coarse:min-h-11"
                >
                  <TvsSign kind={o.tvs} pale={o.pale} size={18} className="shrink-0" />
                  <span className="min-w-0 tabular">{t("{kind} from the {radar} radar, scan {time}", { kind: o.tvs, radar: radarTown(o.radar), time: clockIn(timeZone, o.time, t.locale) })}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The radar's own largest size, in its steps. The list has 0.01 for anything under its first one, half an inch. */
const hailSize = (inches: number, size: (mm: number) => string, t: Translator) => (inches < 0.5 ? t("Small, under {size}", { size: size(12.7) }) : t("About {size}", { size: size(inches * 25.4) }));

/** How much water (VIL, kg/m²) a storm holds. The steps are our choice, not counted. */
const waterWord = (vil: number) => (vil >= 45 ? "A huge amount" : vil >= 25 ? "A lot" : vil >= 10 ? "Some" : "A little");

/** The radar scale's own words for its colors (legend-card `WORDS`), so that card and scale say the same. */
const rainWord = (dbz: number, hail: number | null) => (dbz >= 65 && (hail ?? 0) >= 50 ? "Heavy, hail likely" : dbz >= 50 ? "Heavy" : dbz >= 35 ? "Moderate" : "Light rain");

/**
 * Past this far from the radar (km) no rotation in its list isn't "none": it hardly finds any there, though the storms are
 * as strong (on days of 2022 to 2026 a tornado signature came from farther than 240 km not once). One it does find is told.
 */
const ROTATION_RANGE_KM = 230;
/** This near to its radar (km) a storm may well be higher than its highest beam (19.5 degrees: some 35,000 ft at 30 km, less when nearer), which is all the list has then. */
const OVER_BEAM_KM = 30;

/** One NEXRAD storm cell: where it is, signatures, hail, motion and arrival at the selected location. */
export function StormCellDetail({
  cell: c,
  ended = false,
  now,
  timeZone,
  location,
  cells = NO_CELLS,
  warned,
  at,
  look,
  soft = false,
  onSelect,
  onClose,
  hideTitle = false,
  className,
  more,
}: {
  cell: Drawn;
  /** It was opened as a rotation, and the newest scan no longer shows one. */
  ended?: boolean;
  now: number;
  timeZone: PlaceZone;
  location: { lat: number; lon: number; name: string };
  /** Every cell on the map, for the other detections around a rotation, and what picks one of them. */
  cells?: readonly Drawn[];
  /** The warning for a storm that holds for the place (lib/storm-course `warnedAt`): that one speaks first. Never left out, or the card would calm under it. */
  warned: Warned;
  /** What else can be done with this storm (seeing it in 3D), under its numbers. */
  more?: React.ReactNode;
  /** The official warnings at the storm's own place (lib/storm-course `atStorm`): whether it may calm about the rotation. */
  at: AtStorm;
  /** Where it stands in the sky (lib/where-to-look). */
  look?: string | null;
  /** It's told for its rain alone (lib/storms-near `cellOnlyRain`): smaller words, and its minutes only while they hold. */
  soft?: boolean;
  onSelect?: (c: StormCell) => void;
  onClose?: () => void;
  hideTitle?: boolean;
  className?: string;
}) {
  const fmt = useFormat();
  const t = useT();
  const where = useWhere(location, timeZone, now);
  const level = cellSeverity(c);
  const going = stormCourse(c, location, now);
  // With a slow one overhead already, the minutes until its middle comes would say it's still on its way.
  const eta = going?.kind === "over" ? null : cellEta(c, location, { now });
  const course = courseUnder(going, warned);
  const comes = course && courseWords(course, t, fmt.distanceKm, untilIn(timeZone, c.time, now, t));
  const { tvs } = c;
  // Most hail reported is smaller than the radar's size, and most small hail stays small: said only where no warning holds, or may.
  const calm = at === "calm" && !warned;
  const hailNote = calm ? (hailReported(c.maxHailIn, t, fmt.units) ?? (now - Date.parse(c.time) <= CELL_OLD_MS ? hailGrows(c.maxHailIn, t, fmt.units) : null)) : null;
  // The weather service gives VIL out to there, and calls it too high for some storms before that already.
  const tooFar = (c.rangeKm ?? 0) > HAIL_RANGE_KM;
  // The minutes are bold: split the sentence around them.
  const vague = soft && eta != null && minutes(eta) > MINUTES_HOLD;
  const reach = (vague ? t("Our estimate: the storm comes near {place} {eta} if it holds its course.", { place: location.name }) : soft ? t("Our estimate: the storm comes near {place} in about {eta} if it holds its course.", { place: location.name }) : t("Our estimate: the storm reaches {place} in about {eta} if it holds its course.", { place: location.name })).split("{eta}");
  return (
    <div className={cn("min-w-0 space-y-4", className)}>
      {!hideTitle && (
        <Title
          color={CELL_COLORS[level]}
          mark={tvs && <TvsSign kind={tvs} pale={c.pale} size={20} className="mt-0.5 shrink-0" />}
          title={t(tvs ? TVS_TITLE[tvs] : CELL_LEVEL_LABEL[level])}
          sub={t("Cell {id} on {radar}, scan {time}", { id: c.stormId, radar: c.radar, time: clockIn(timeZone, c.time, t.locale) })}
          onClose={onClose}
          closeLabel={t("Close storm cell")}
        />
      )}
      <div>
        {comes && <p className="mb-0.5 text-lg leading-6 font-semibold text-ink tabular">{comes.line}</p>}
        <p className="text-sm leading-[1.375rem] font-medium text-ink tabular">{sentence(where(c))}</p>
        {comes?.note && <p className="mt-1 text-[0.8125rem] leading-[1.125rem] text-ink-2">{[t(COURSE_NOTE), !warned && anotherCanFollow(c, location, now, cells) && t(ANOTHER_NOTE)].filter(Boolean).join(" ")}</p>}
        {look && <p className="mt-1 text-sm leading-[1.375rem] text-ink">{look}</p>}
      </div>
      {at === "warned" && <p className="text-sm leading-[1.375rem] font-semibold text-ink">{t("An official warning is in effect where this storm is.")}</p>}
      {ended && <p className="text-sm leading-[1.375rem] text-ink">{t("The newest radar scan no longer shows the tight rotation in this storm.")}</p>}
      {tvs && <Rotation cell={{ ...c, tvs }} calm={at === "calm"} warned={at === "warned" || warned === "here"} others={cells} timeZone={timeZone} onSelect={onSelect} />}
      {/* Under a tornado warning for the place the page's bar says to take cover now: here it would sound as if it were still to come. */}
      {level >= 3 && !(tvs && warned === "here") && (
        <p className="text-sm leading-[1.375rem] text-ink">
          {!tvs && `${at === "calm" ? t("The radar sees this storm spinning. That doesn't mean a tornado.") : t("The radar sees it spinning.")} `}
          {warned !== "here" && t("When a tornado warning covers your place, take cover at once.")}
        </p>
      )}
      {eta != null && (
        <p className="rounded-[var(--radius-control)] border border-line-strong bg-surface-2 px-3 py-2 text-sm text-ink">
          {reach[0]}
          <span className="font-semibold tabular">{vague ? (maybeSoon(minutes(eta)) ? `${t("within the hour, maybe soon")},` : t("within the hour")) : `${minutes(eta)} min`}</span>
          {reach[1]}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-x-4 max-[17rem]:grid-cols-1 gap-y-3">
        <Fact label={t("Rain")} tech={c.maxDbz != null && t("{n} dBZ at its strongest", { n: Math.round(c.maxDbz) })}>{c.maxDbz != null ? t(rainWord(c.maxDbz, c.hailProb)) : "—"}</Fact>
        <Fact label={t("Moving")}>{c.motion && c.motion.speedKt >= 1 ? t("Toward the {dir}, {speed}", { dir: t(compassWord(cellHeading(c.motion))), speed: fmt.wind(c.motion.speedKt * KT_TO_MS) }) : c.motion ? t("Stationary") : t("Not known yet")}</Fact>
        <div className="col-span-full">
          <Fact label={t("Hail")} note={hailNote} tech={hailUnseen(c) ? t("Too far from the radar to tell hail.") : c.hailProb != null && (c.severeHailProb != null ? t("{n}% chance of hail in this storm, {m}% of large hail", { n: c.hailProb, m: c.severeHailProb }) : t("{n}% chance of hail in this storm", { n: c.hailProb }))}>
            {hailUnseen(c) ? t("Not known") : c.maxHailIn != null && c.maxHailIn > 0 ? hailSize(c.maxHailIn, fmt.precip, t) : c.hailProb === 0 ? sentence(t("none")) : "—"}
          </Fact>
        </div>
        {c.tvs || c.meso != null || (c.rangeKm ?? 0) <= ROTATION_RANGE_KM ? (
          <Fact label={t("Rotation")} tech={c.tvs ?? (c.meso != null && t("Meso, rank {n}", { n: c.meso }))}>{c.tvs || c.meso != null ? t(c.tvs ? "Tight and fast" : c.meso! >= MESO_RANK ? "Yes" : "Weak") : sentence(t("none"))}</Fact>
        ) : (
          <Fact label={t("Rotation")} tech={t("Too far from the radar to tell.")}>{t("Not known")}</Fact>
        )}
        <Fact label={t("Top of its strong core")} tech={c.topKft != null && t("The whole storm reaches higher")}>{c.topKft == null ? "—" : (c.rangeKm ?? Infinity) <= OVER_BEAM_KM ? t("At least {height}", { height: fmt.height(c.topKft * 304.8) }) : fmt.height(c.topKft * 304.8)}</Fact>
        {/* A word, not a depth: "1.77 in" would read as the rain that falls here. */}
        <Fact label={t("Rain and ice inside the storm")} tech={c.vil != null && (tooFar ? t("Too far from the radar to tell.") : `VIL ${Math.round(c.vil)}\u00a0kg/m²`)}>{c.vil == null ? "—" : tooFar ? t("Not known") : t(waterWord(c.vil))}</Fact>
      </dl>
      {more}
      <p className="label">{t("Radar storm-cell algorithms (SCIT, HDA, MDA, TDA). Automated, unverified signals.")}</p>
    </div>
  );
}

const REPORTS_SHOWN = 40;

/** Report counts by kind, and the reports: the nearest first, or the newest in the whole country. With none near, a sentence and the list behind a button. */
export function StormReportsList({
  reports,
  hours,
  now,
  timeZone,
  location,
  selectedId,
  waits,
  onSelect,
}: {
  /** What stands in place of "none" while that isn't known. Without it the list is a recent answer, and may say so. */
  waits?: React.ReactNode;
  reports: StormReport[];
  hours: number;
  now: number;
  timeZone: PlaceZone;
  location: LatLon & { name: string };
  selectedId: string | null;
  onSelect: (r: StormReport) => void;
}) {
  const t = useT();
  const fmt = useFormat();
  const magnitude = useMagnitude();
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focusOn = useFocusAfter(box);
  const [order, setOrder] = useState<"nearest" | "newest">("nearest");
  const { lat, lon } = location;
  const byDistance = useMemo(() => reports.map((r) => ({ r, km: haversineKm({ lat, lon }, r) })).sort((a, b) => a.km - b.km || Date.parse(b.r.time) - Date.parse(a.r.time)), [reports, lat, lon]);
  if (waits && !(byDistance[0] && byDistance[0].km <= NEAR_CELL_KM) && !shown) return waits;
  if (!reports.length && now < LSR_SINCE) return <EmptyState title={t("Storm reports don't go back this far.")} />;
  if (!reports.length) {
    return <EmptyState title={t("No storm reports")}>{t.plural(hours, "No NWS local storm reports in the last hour.", "No NWS local storm reports in the last {n} hours.")}</EmptyState>;
  }
  if (byDistance[0]!.km > NEAR_CELL_KM && !shown) {
    return (
      <Folded onShow={(e) => (focusOn(e, "[role=radio][aria-checked=true], li button"), setShown(true))} n={Math.min(REPORTS_SHOWN, reports.length)}>
        {t("No storm reports near {place}. The list covers the whole US.", { place: placeInSentence(location.name) ?? t("your place") })}
      </Folded>
    );
  }
  const counts = new Map<ReportGroup, number>();
  for (const r of reports) counts.set(reportGroup(r.kind), (counts.get(reportGroup(r.kind)) ?? 0) + 1);
  const listed = (order === "nearest" ? byDistance : [...byDistance].sort((a, b) => Date.parse(b.r.time) - Date.parse(a.r.time))).slice(0, REPORTS_SHOWN);
  return (
    <div ref={box}>
      <div className="flex flex-wrap gap-x-4 gap-y-1 px-4 py-3">
        <span className="text-xs text-ink-2">{t("In the whole US:")}</span>
        {REPORT_GROUPS.filter((g) => counts.get(g)).map((g) => (
          <span key={g} className="flex items-center gap-1.5 text-xs text-ink-2 tabular">
            <span className="size-2 rounded-full" style={{ background: REPORT_GROUP_COLORS[g] }} aria-hidden />
            {t(GROUP_LABEL[g])} {counts.get(g)}
          </span>
        ))}
      </div>
      {reports.length > 1 && (
        <Segmented
          ariaLabel={t("Order of the reports")}
          size="sm"
          value={order}
          onChange={setOrder}
          className="mx-4 mb-3 w-fit"
          options={[
            { value: "nearest", label: t("Nearest first") },
            { value: "newest", label: t("Newest first") },
          ]}
        />
      )}
      <ul className="divide-y divide-line border-t border-line">
        {listed.map(({ r, km }) => {
          const m = magnitude(r);
          return (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onSelect(r)}
                aria-current={selectedId === r.id || undefined}
                className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2", selectedId === r.id && "bg-surface-2")}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: REPORT_COLORS[r.kind] }} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[0.8125rem] font-medium text-ink">
                    {t(reportTitle(r.typeText))}
                    {m && <span className="text-ink-2"> · {m}</span>}
                  </span>
                  <span className="block truncate text-xs text-ink-3">
                    {km <= NEAR_CELL_KM && `${sentence(t("{distance} away", { distance: fmt.distanceKm(km) }))} · `}
                    {[placeName(r.place), reportRegion(r.state, t)].filter(Boolean).join(", ")}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-ink-3 tabular" title={clockIn(timeZone, r.time, t.locale)}>
                  {timeAgo(Date.parse(r.time), now, t)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {reports.length > listed.length && (
        <p className="label border-t border-line px-4 py-3">{t(order === "nearest" ? "Nearest {n} of {total}; all are on the map." : "Newest {n} of {total}; all are on the map.", { n: listed.length, total: reports.length })}</p>
      )}
    </div>
  );
}

/** Beyond this, some 300 miles, a storm isn't near anybody. */
const NEAR_CELL_KM = 480;

/** Instead of a list with nothing near: that there's nothing, and the button to the rest. */
function Folded({ n, onShow, children }: { n: number; onShow: (e: React.MouseEvent) => void; children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-1 pb-3 text-xs leading-[1.125rem] text-ink-2">
      <p>{children}</p>
      {n > 0 && (
        <Button size="sm" onClick={onShow}>
          {t("Show the list ({n})", { n })}
        </Button>
      )}
    </div>
  );
}

/** The severe radar cells near the place first (lib/storm-list), and every radar-detected rotation. */
export function StormCellList({
  cells,
  now,
  timeZone,
  location,
  rotationsOnly = false,
  rain = false,
  echoes,
  abroad = false,
  selectedId,
  waits,
  warned,
  known,
  warnings = NO_WARNINGS,
  onSelect,
}: {
  /** The official warnings on the map: a storm in one of them keeps its minutes. */
  warnings?: readonly WeatherAlert[];
  /** Every storm the page knows of, `cells` or more. */
  known?: readonly StormCell[];
  /** As for a storm's card (lib/storm-course `warnedAt`): nothing here may calm under a warning. */
  warned: Warned;
  /** What stands in place of "none" while that isn't known. Without it the list is a recent answer, and may say so. */
  waits?: React.ReactNode;
  cells: readonly StormCell[];
  now: number;
  /** The place's zone, which the scans' times read in. */
  timeZone: PlaceZone;
  location: LatLon & { name: string };
  /** The storm cells are switched off, and only the radar-detected rotations are on the map. */
  rotationsOnly?: boolean;
  /** What is over the place is no storm (lib/storm-word). */
  rain?: boolean;
  /** Nor are these, on their way. */
  echoes?: readonly string[];
  /** The place is outside the lower 48 states, or the National Weather Service doesn't cover it: storms a continent away wait behind a button. */
  abroad?: boolean;
  selectedId: string | null;
  onSelect: (c: StormCell) => void;
}) {
  const fmt = useFormat();
  const t = useT();
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const focusOn = useFocusAfter(box);
  const [order, setOrder] = useState<StormOrder>("nearest");
  const where = useWhere(location, timeZone, now);
  const top = useMemo(() => listedCells(cells, location, now, order), [cells, location, now, order]);
  const onlyRain = useMemo(() => cellOnlyRain(location, warnings, now, warned), [location, warnings, now, warned]);
  // Also those not drawn because nobody has seen them lately: where they are isn't known.
  const coming = useMemo(() => stormsNear(known ?? cells, location, now, onlyRain, echoes), [known, cells, location, now, onlyRain, echoes]);
  // Of those the list has: a weak storm nearby is on the map only.
  const far = abroad && top.every((x) => x.km > NEAR_CELL_KM);
  const weak = far && !rotationsOnly && cells.some((c) => haversineKm(location, c) <= NEAR_CELL_KM);
  const none = coming.is === "none";
  const weather = useWeatherHere();
  const here = useMemo(() => fallsHere(known ?? cells, location, now, weather), [known, cells, location, now, weather]);
  const said = stormsNearWords(coming, t, warned, !waits && !rotationsOnly, here, rain);
  const answer = said && (
    <div className="px-4 pt-0.5 pb-2.5">
      <p className="text-[0.9375rem] leading-[1.3125rem] font-semibold text-ink">{said.line}</p>
      {said.note && <p className="mt-0.5 text-xs leading-[1.125rem] text-ink-2">{said.note}</p>}
    </div>
  );
  // A storm that the list has no row for may be the one that comes: the answer stands above a list that's empty or put away, too.
  const above = !none && answer;
  if (waits && (!top.length || (far && !shown)))
    return (
      <>
        {above}
        {waits}
      </>
    );
  if (far && !shown) {
    return (
      <>
        {above}
        <Folded onShow={(e) => (focusOn(e, "[role=radio][aria-checked=true], li button"), setShown(true))} n={top.length}>
          {t(rotationsOnly ? "No detected rotation near {place}. The list covers US radars." : !none ? "The storms are on the map. The list covers US radars." : weak ? "Only weak storms near {place}; they are on the map. The list covers US radars." : "No storm cells near {place}. The list covers US radars.", { place: placeInSentence(location.name) ?? t("your place") })}
        </Folded>
      </>
    );
  }
  if (!top.length)
    return (
      <>
        {above}
        {(rotationsOnly || none || !above) && <p className="px-4 py-3 text-xs text-ink-3">{t(rotationsOnly ? "No radar has detected this kind of rotation right now." : none ? "No radar cells with rotation or severe hail right now." : "The storms are on the map.")}</p>}
      </>
    );
  const isPicked = (x: ListedCell) => selectedId != null && (x.c.id === selectedId || x.also.includes(selectedId));
  // By strength is a look at the whole country. Else what's far off and not on its way waits behind a button.
  const courses = new Map(top.map((x) => [x, stormCourse(x.c, location, now)]));
  const folds = (x: ListedCell) => order === "nearest" && x.km > NEAR_LIST_KM && x.eta == null && courses.get(x)?.kind !== "toward-late";
  const away = top.filter(folds);
  const open = shown || away.some(isPicked);
  const rows = open ? top : top.filter((x) => !folds(x));
  return (
    <div ref={box}>
      {answer ||
        (waits && <p className="px-4 pt-0.5 pb-2.5 text-xs leading-[1.125rem] text-ink-2">{t("This list isn't up to date. Newer storms may be missing.")}</p>)}
      {top.length > 1 && (
        <Segmented
          ariaLabel={t("Order of the storms")}
          size="sm"
          value={order}
          onChange={setOrder}
          className="mx-4 mt-0.5 mb-1.5 w-fit"
          options={[
            { value: "nearest", label: t("Most important first") },
            { value: "strongest", label: t("Strongest first") },
          ]}
        />
      )}
      <ul className="divide-y divide-line">
        {rows.map((x) => {
          const { c, level, tvs, eta } = x;
          const picked = isPicked(x);
          const course = courseUnder(courses.get(x) ?? null, warned);
          return (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onSelect(c)}
              aria-current={picked || undefined}
              className={cn("flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2", picked && "bg-surface-2")}
            >
              {tvs ? <TvsIcon kind={tvs} size={18} className="-mx-1 shrink-0 text-ink" /> : <span className="size-2.5 shrink-0 rounded-full" style={{ background: CELL_COLORS[level] }} aria-hidden />}
              <span className="min-w-0 flex-1">
                <span className="block text-[0.8125rem] leading-[1.125rem] font-medium break-words text-ink">{t(tvs ? "Rotating storm, tight and fast" : CELL_LEVEL_LABEL[level])}</span>
                {course && <span className="block text-xs leading-[1.125rem] font-medium break-words text-ink">{courseWords(course, t, fmt.distanceKm, untilIn(timeZone, c.time, now, t)).line}</span>}
                <span className="block text-xs leading-[1.125rem] text-ink-2 tabular">
                  {sentence(where(c))}
                  {c.maxHailIn && c.maxHailIn >= 0.5 ? ` · ${t("hail {size}", { size: fmt.precip(c.maxHailIn * 25.4) })}` : hailUnseen(c) ? ` · ${t("too far from the radar to tell hail")}` : ""}
                </span>
              </span>
              {eta != null && minutes(eta) > MINUTES_HOLD && level < 2 && onlyRain(c) ? (
                <span className="max-w-20 shrink-0 text-right text-xs leading-[1.125rem] font-medium text-ink">{t(maybeSoon(minutes(eta)) ? "within the hour, maybe soon" : "within the hour")}</span>
              ) : eta != null && (
                <span className="shrink-0 text-xs font-medium text-ink tabular">
                  <span aria-hidden>{minutes(eta)} min</span>
                  <span className="sr-only">{t("arrives in about {n} min", { n: minutes(eta) })}</span>
                </span>
              )}
            </button>
          </li>
          );
        })}
      </ul>
      {away.length > 0 && !open && (
        <div className="px-4 pt-1.5 pb-3">
          <Button size="sm" aria-expanded={false} onClick={(e) => (focusOn(e, `li:nth-child(${rows.length + 1}) button`), setShown(true))}>
            {t("Farther than {distance} ({n})", { distance: whole(fmt.distanceKm(NEAR_LIST_KM)), n: away.length })}
          </Button>
        </div>
      )}
    </div>
  );
}
