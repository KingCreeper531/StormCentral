"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { flowing } from "@/lib/alert-flowing";
import { firstWords } from "@/lib/alert-first-words";
import { withoutCodes } from "@/lib/alert-text";
import { whatOf } from "@/lib/alert-what";
import { endsAt } from "@/lib/alerting/told";
import { whenText } from "@/lib/alert-when";
import { whenLine } from "@/lib/alert-when-line";
import { ownWords } from "@/lib/own-advice";
import { InSpanish } from "../daily/in-spanish";
import { inEnglish, isFlooding, langOf } from "@/lib/warning-advice";
import { alertCategory, tagLabel } from "@/lib/alerts";
import { getJson } from "@/lib/api/http";
import type { WeatherAlert } from "@/lib/api/types";
import { canadaLangOf, canadaPage, canadaVersion, type CanadaFrench } from "@/lib/canada-details";
import type { PlaceZone } from "@/lib/clock";
import { GAUGE_POST_ON, gaugeHref } from "@/lib/gauge-post/switch";
import { floodMeaning, useRivers, withRiver } from "@/lib/flood-part";
import { deviceLangs } from "@/lib/i18n/lang";
import { alertName, tagsBeside } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { stormEta } from "@/lib/science/storm-motion";
import { compassPoint, distanceToGeometryKm, haversineKm, type LatLon } from "@/lib/geo";
import { coverageOf, insideLine, windMs, type Place } from "@/lib/opening";
import { EDGE_KM } from "@/lib/storm-course";
import { everywhere, townsIntro } from "@/lib/path-list-words";
import { anyMinute, isSoon } from "@/lib/path-words";
import { nearestFirst, townTime } from "@/lib/path-towns";
import { type PathTown } from "@/lib/storm-path";
import { thePainter } from "@/lib/zones/painter";
import { WARNING_LINE } from "@/lib/first-visit";
import { PATH_EVENTS, PATH_MINUTES, pathTimed } from "@/lib/storm-path-rules";
import { isSurge, readForDams } from "@/lib/surge/when";
import { cn } from "@/lib/utils";
import { KT_TO_MS } from "@/lib/weather/units";
import { withArticle } from "@/lib/weather/say-time";
import { clockIn, issuedIn } from "@/lib/weather/view";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useStormPathStore } from "@/store/storm-path-store";
import { LayerPart } from "../map/layers/layer-part";
import { IconButton } from "../ui/button";
import Link from "../ui/link";
import { AlertTag, HazardSwatch } from "./alert-list";
import { AlsoHere } from "./also-here";
import { InThisWarning } from "./in-this-warning";
import { productLink, useFullAlert } from "./use-full-alert";
import { isSpotterSource, type AlertReports } from "@/lib/alert-reports";
import { LSR_SINCE } from "@/lib/nearby-reports";
import { reportMagnitude, reportTitle } from "@/lib/feeds/report-words";
import { placeName, sourceLabel } from "@/lib/feeds/report-words-more";
import { useKnownAlerts, useLocalAlerts } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { useNow } from "@/hooks/use-now";
import { usePart } from "@/hooks/use-part";
import { keyOfAlert, type WarningKey } from "@/lib/what-came-key";
import { timeAgo } from "@/lib/time";

const damLine = () => import("./few-parts").then((m) => m.DamLine);
const surgeHere = () => import("./few-parts").then((m) => m.SurgeHere);

/** Whether the warning holds for the person's place, and what its outline is: some took it for the storm. */
function Covers({ alert: a, place, own, past }: { alert: WeatherAlert; place: Place; own: boolean; past: boolean }) {
  const t = useT();
  const fmt = useFormat();
  const holds = thePainter()?.holds(a, place);
  const covers = coverageOf(a, place, own, holds);
  const drawn = !!a.geometry && !a.area && (a.category ?? alertCategory(a.event)) === "warning";
  const km = covers === "outside" && a.geometry ? distanceToGeometryKm(a.geometry, place) : 0;
  const line =
    !drawn || past || covers === "area"
      ? insideLine(a, place, t, own, holds)
      : covers === "inside"
        ? t("Your place is inside this warning")
        : km < EDGE_KM
          ? t("Your place is right at the edge of this warning")
          : t("You are outside this warning, {distance} from its edge", { distance: fmt.distanceKm(km) });
  if (!line) return null;
  return (
    <div className="mt-2.5">
      <p className="text-base leading-6 font-semibold text-ink tabular">{line}</p>
      {drawn && !past && <p className="mt-0.5 text-[0.8125rem] leading-[1.125rem] text-ink-2">{t("The outline is the area warned, not the storm itself.")}</p>}
    </div>
  );
}

/** As many towns as fit without a long scroll: the nearest, then the biggest. */
const MAX_TOWNS = 8;

/** The selected place among the towns in the path: by its name, or right beside it. */
const isPlace = (town: PathTown, place: Place) => town.name === place.name.split(",")[0]!.trim() || haversineKm(town, place) < 3;

/** A headline that says nothing but the name and "until further notice", as the sheet's first lines do. */
const ONLY_UNTIL = /^\W*flood warning (?:(?:remains|is|now) )*in effect until further notice\W*$/i;

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 text-lg leading-6 font-medium break-words text-ink tabular">{children}</dd>
    </div>
  );
}

/** An alert of Canada's in French, for whoever reads its warnings in French. `english`: why there's a word about the language beside the English text, which stays until the French one is here. */
function useCanadasFrench(a: WeatherAlert): { french: CanadaFrench | null; english: "only" | "late" | null } {
  const t = useT();
  const wanted = canadaLangOf(useAlertsStore((s) => s.settings.canadaLang), deviceLangs()) === "fr" && a.source === "eccc";
  const version = wanted ? canadaVersion(a) : "";
  const q = useQuery({
    queryKey: ["canada-french", a.id, version] as const,
    queryFn: ({ signal }) => getJson<CanadaFrench>(`/api/canada-french?id=${encodeURIComponent(a.id)}&version=${version}`, { signal }),
    enabled: wanted,
    // A version's words don't change.
    staleTime: Infinity,
    retry: 1,
    retryDelay: 3000,
    // Our server may have it a minute later.
    refetchInterval: ({ state }) => state.status === "error" && 60_000,
  });
  if (!wanted) return { french: null, english: a.source === "eccc" && t.lang !== "en" ? "only" : null };
  return { french: q.data ?? null, english: q.isError ? "late" : null };
}

/** Said to whoever reads the app, or Canada's warnings, in another language than the text that's shown. */
function CanadasLanguage({ why, at }: { why: "only" | "late"; at: LatLon }) {
  const t = useT();
  return (
    <p className="mt-2 mb-1 text-xs text-ink-2">
      {why === "only" ? t("Environment Canada's text is in English here.") : t("The French text of this version can't be had right now. This is the English one.")}{" "}
      {why === "late" && (
        <a href={canadaPage("fr", at)} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">
          {t("In French on {site}", { site: "meteo.gc.ca" })}
        </a>
      )}
    </p>
  );
}

/** So many names are read at a glance; a flood watch for half a coast has eighty, and what to know stood under all of them. */
const FEW_AREAS = 12;
/** The counties or areas an alert is for; many of them behind their number. */
export function Areas({ text, lang }: { text: string; lang?: string }) {
  const t = useT();
  const n = text.split(";").length;
  const names = (
    <p lang={lang} className="mt-1 text-xs text-ink-3">
      {text}
    </p>
  );
  if (n <= FEW_AREAS) return names;
  return (
    <details className="mt-1 text-xs text-ink-2">
      <summary className="cursor-pointer pointer-coarse:py-3">{t("For {n} counties or areas", { n })}</summary>
      {names}
    </details>
  );
}

/**
 * Full warning text and impact facts. Unstyled container: the caller places
 * it (map overlay on desktop, inside the bottom sheet on phones).
 * `onClose` renders a close button in the title row; `hideTitle` drops the
 * swatch and event name when the surrounding header already shows them.
 * `whole` is for reading it in a dialog of its own (opening/warning-sheets),
 * which has the title: all of the text at once, the area it covers, and no
 * second dialog role.
 */
export function AlertDetail({
  alert: given,
  now,
  onClose,
  hideTitle = false,
  whole = false,
  className,
  timeZone,
  reports,
  tracked = false,
  own,
}: {
  alert: WeatherAlert;
  /** The page's storm tracking has a time for this storm (lib/opening-tracks `hasTrackedTime`): no second one here, only that it can be any minute. */
  tracked?: boolean;
  /** One of the place's own alerts, whatever its drawn outline says. */
  own: boolean;
  /** NWS storm reports filed inside the warning (lib/alert-reports). */
  reports?: AlertReports;
  now: number;
  /** The selected location's zone; times use the device's when omitted, and name it when null (not known yet). */
  timeZone: PlaceZone;
  onClose?: () => void;
  hideTitle?: boolean;
  whole?: boolean;
  className?: string;
}) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  // Hazard-map alerts arrive without their text: fetch it now.
  const { alert: a, loading, failed, replaced } = useFullAlert(given);
  const link = productLink(a);
  const fmt = useFormat();
  const [open, setExpanded] = useState(false);
  const expanded = whole || open;
  // The archive's bulletins come with their lines for machines; the link under the text leads to the original.
  const { french, english } = useCanadasFrench(a);
  const text = french?.text ?? a.description;
  /** So that a screen reader says it as French, or in Spanish as English. */
  const lang = french ? "fr" : langOf(a, t);
  const textId = useId();
  // As the banner does: no guessing further ahead than the warning is about.
  const reach = a.motion && !tracked && !replaced && PATH_EVENTS.has(a.event) ? stormEta(a.motion, loc, 15, now) : null;
  const eta = reach != null && reach <= PATH_MINUTES ? reach : null;
  // The page's tracking has the time, but that alone would let somebody in the warned area wait for it.
  const soon = tracked && own && !replaced && PATH_EVENTS.has(a.event);
  // Towns the storm reaches in the next hour, from the map's storm path layer (empty when tracks are off).
  const lit = useStormPathStore((s) => s.river === a.id);
  const towns = useStormPathStore((s) => s.towns[a.id]);
  // The place itself has its time above, or in the page's storm tracking.
  const path = nearestFirst((tracked || eta != null ? towns?.filter((town) => !isPlace(town, loc)) : towns) ?? []);
  const timed = a.motion != null && pathTimed(a.motion, now);
  const clock = (at: number) => (timed ? withArticle(clockIn(timeZone, at, t.locale), t) : null);
  // A replay's warning is over by now, whatever its own moment says.
  const today = useNow();
  const over = endsAt(a) < today;
  const past = over ? keyOfAlert(a) : null;
  const rivers = useRivers([a]);
  const event = withRiver(alertName(t.lang, a), a, t);
  const flood = floodMeaning(a, now, t);
  // Its own text is English: what to do stands above it in ours.
  // With a flash flood or a storm surge on for the place too, nobody is sent to a basement.
  const { here } = useKnownAlerts(useLocalAlerts());
  const ours = over || replaced ? "" : ownWords(a, isFlooding(here), t);
  // What is happening stands right under the times, in the agency's words, unless the river's own line says it.
  const happening = useMemo(() => whatOf(text, a.event, a.source, a.tags), [text, a.event, a.source, a.tags]);
  const what = !flood && !over && !replaced ? happening : null;
  const words = useMemo(() => {
    if (a.source === "spotter") return text;
    // The few lines shown at first go on where that ends.
    const some = expanded ? withoutCodes(text) : what?.rest ? withoutCodes(what.rest) : firstWords(text);
    // Canada breaks no line in the middle of a sentence: each of its lines is meant.
    return a.source === "eccc" ? some : flowing(some);
  }, [a.source, text, expanded, what]);
  // Its text begins with every gauge of the river: one's own comes first here.
  const gauge = a.description && !over && !replaced ? rivers?.gaugeOf(a, now, t) : null;
  const feet = (n: string) => `${n}\u00a0ft`;
  // The sheet that shows it whole has said until when.
  const until = whole ? "" : (whenText(a, timeZone, now, t) ?? "");
  const gust = windMs(a.hazards.maxWind);
  const hasFacts = !!(a.hazards.maxHail || a.hazards.maxWind || a.hazards.tornado || a.motion);
  // "Observed" repeats the Tornado fact below.
  const tags = tagsBeside(a).filter((tag) => !a.hazards.tornado || tag !== "OBSERVED");
  // What to do comes before the agency's long text. Where our own line has said it already, theirs stays below: not twice in a row.
  // Radar's card has the other warnings there right after this, which twenty lines about a winter storm would push away.
  const safety = a.instruction ? flowing(a.instruction) : "";
  const first = whole && !!safety && !ours && !over && !replaced;
  const between = first || tags.length > 0 || hasFacts || !!reports;
  const language = english ? <CanadasLanguage why={english} at={loc} /> : !french && inEnglish(a, t) && <p className="mb-1 text-xs text-ink-2">{t("In English:")}</p>;
  const issued = (
    <>
      {!whole && <p className="text-xs text-ink-3">{a.sender}</p>}
      <p className="text-xs text-ink-3 tabular">
        {a.sent ? t("Issued {issued}, {when}", { issued: issuedIn(timeZone, a.issued ?? a.sent, now, t), when: until }).replace(/, $/, "") : !whole && whenLine(a, timeZone, now, t)}
      </p>
    </>
  );

  return (
    // A warning line: the question where somebody lives waits while one is open where it would stand.
    <div {...WARNING_LINE} className={cn("min-w-0", className)} {...(!whole && { role: "dialog", "aria-label": event })}>
      {hideTitle ? (
        <div>{issued}</div>
      ) : (
        <div className="flex items-start gap-3">
          <HazardSwatch color={a.color} event={a.event} className="mt-2" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base leading-6 font-semibold text-ink">{event}</h3>
            <div className="mt-0.5">{issued}</div>
          </div>
          {onClose && (
            <IconButton label={t("Close alert")} size="sm" onClick={onClose} className="-mt-1 -mr-1.5">
              <X className="size-4" aria-hidden />
            </IconButton>
          )}
        </div>
      )}

      {/* The sheet that shows it whole has its own. */}
      {!whole && <InSpanish className="mt-1" />}

      {!whole && <Covers alert={a} place={loc} own={own} past={over} />}

      {own && !over && !replaced && isSurge(a.event) && <LayerPart load={surgeHere} urgent props={{ place: loc, text: `${a.headline ?? ""} ${a.description}`, now, timeZone }} />}

      {!over && !replaced && readForDams(a) && <LayerPart load={damLine} urgent props={{ alert: a }} />}

      {replaced && <p className="mt-2 text-sm font-semibold text-ink">{t("The National Weather Service has since updated or ended this one.")}</p>}

      {flood && !over && !replaced && <p className="mt-2 text-sm leading-[1.375rem] font-medium text-ink">{flood}</p>}

      {ours && (
        <div className="mt-2">
          <p className="text-sm leading-[1.375rem] font-medium text-ink">{ours}</p>
          <p className="mt-0.5 text-xs text-ink-2">{t("This is general safety advice, not part of the warning.")}</p>
        </div>
      )}

      {what && (
        <div className="mt-2">
          {language}
          <p lang={lang} className="text-sm leading-[1.375rem] font-medium break-words whitespace-pre-line text-ink">
            {what.what}
          </p>
        </div>
      )}

      {first && (
        <div className="mt-2">
          <p className="label">{t("Safety instructions")}</p>
          {!what && inEnglish(a, t) && <p className="mt-1 text-xs text-ink-2">{t("In English:")}</p>}
          <p lang={langOf(a, t)} className="mt-0.5 text-sm leading-[1.375rem] break-words whitespace-pre-line text-ink">{safety}</p>
        </div>
      )}

      {/* Under what to do and what's coming, which nothing pushes down. */}
      {!whole && <AlsoHere alert={a} now={now} timeZone={timeZone} />}

      {gauge && (
        <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 max-[17rem]:grid-cols-1 gap-y-3 border-t border-line pt-3">
          {gauge.stage && <Fact label={t("Water level, {when}", { when: issuedIn(timeZone, gauge.stage.at, now, t) })}>{feet(gauge.stage.feet)}</Fact>}
          {gauge.crest && <Fact label={gauge.crest.when ? t("Highest, {when}", { when: gauge.crest.when }) : t("Highest, by the forecast")}>{feet(gauge.crest.feet)}</Fact>}
          {gauge.floods && <Fact label={t("Flooding begins at")}>{feet(gauge.floods)}</Fact>}
        </dl>
      )}
      {GAUGE_POST_ON && gauge && gaugeHref(a, rivers?.riverOf(a)) && (
        <Link href={gaugeHref(a, rivers?.riverOf(a))!} className="mt-2.5 inline-block text-[0.8125rem] font-medium text-[color-mix(in_srgb,var(--color-accent)_70%,var(--color-ink))] hover:underline pointer-coarse:min-h-11">
          {t("The gauge on a map, and in 3D")}
        </Link>
      )}

      {lit && <p className="mt-2.5 text-[0.8125rem] leading-[1.125rem] text-ink-2">{t("Blue on the map: the river it names. The water can go far beyond the line.")}</p>}

      {tags.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1">
          {tags.map((tag) => (
            <AlertTag key={tag}>{tagLabel(tag)}</AlertTag>
          ))}
        </div>
      )}

      {hasFacts && (
        <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 max-[17rem]:grid-cols-1 gap-y-3 border-t border-line pt-3">
          {a.hazards.maxHail && <Fact label={t("Max hail")}>{t("{size}", { size: fmt.precip(Number(a.hazards.maxHail) * 25.4) })}</Fact>}
          {a.hazards.maxWind && <Fact label={t("Max wind")}>{gust ? fmt.wind(gust) : a.hazards.maxWind}</Fact>}
          {a.hazards.tornado && (
            <Fact label={t("Tornado")}>{sentence(t(a.hazards.tornado.toLowerCase()))}</Fact>
          )}
          {a.motion && (
            <Fact label={t("Storm motion")}>{a.motion.speedKt > 0 ? t("{dir} at {speed}", { dir: t(compassPoint(a.motion.headingDeg)), speed: fmt.wind(a.motion.speedKt * KT_TO_MS) }) : t("Stationary")}</Fact>
          )}
        </dl>
      )}

      {past && <Came key={a.id} warning={past} />}
      {reports && <SpotterReports r={reports} now={now} />}

      <div className="mt-3 border-t border-line pt-3">
        {a.source === "spotter" && (
          <p className="mb-2 rounded-[4px] bg-caution/15 px-2 py-1.5 text-[0.75rem] font-semibold text-ink">
            {t("Unofficial spotter-network warning. Not from the National Weather Service: always follow official warnings.")}
          </p>
        )}
        {/* Once, before the first words that are; again where some of ours stand between. */}
        {!french && !(what && !between) && inEnglish(a, t) && <p className="mb-1 text-xs text-ink-2">{t("In English:")}</p>}
        {a.headline && a.source !== "spotter" && !(whole && ONLY_UNTIL.test(a.headline)) && <p lang={langOf(a, t)} className="text-sm font-medium text-ink">{a.headline}</p>}
        {french && (
          <p lang="fr" className="text-sm font-medium text-ink">
            {french.name}
          </p>
        )}
        {a.areaDesc && (whole || (a.source && a.source !== "nws")) && (
          <Areas text={french?.areaDesc ?? a.areaDesc} lang={lang} />
        )}
        {loading && <p className="mt-2 text-[0.8125rem] text-ink-3">{t("Loading the full text…")}</p>}
        {failed && <p className="mt-2 text-[0.8125rem] text-caution">{t("Couldn't load the full text right now.")}</p>}
        {a.noText === "gone" && <p className="mt-2 text-[0.8125rem] text-caution">{t("There's a new version of Storm Central. Reload the page to go on.")}</p>}
        {english && !what && <CanadasLanguage why={english} at={loc} />}
        <div id={textId}>
          <p
            lang={lang}
            className={cn(
              "break-words whitespace-pre-line text-ink-2",
              a.source === "spotter" ? "font-mono text-[0.75rem] leading-snug" : "text-[0.8125rem] leading-relaxed",
              ((a.headline && a.source !== "spotter") || (a.source === "eccc" && !english)) && "mt-2",
              !expanded && "line-clamp-6",
            )}
          >
            {words}
          </p>
          {safety && !first && expanded && (
            <div className="mt-3">
              <p className="label">{t("Safety instructions")}</p>
              {inEnglish(a, t) && <p className="mt-1 text-xs text-ink-2">{t("In English:")}</p>}
              <p lang={langOf(a, t)} className="mt-1 text-[0.8125rem] leading-relaxed break-words whitespace-pre-line text-ink">{safety}</p>
            </div>
          )}
        </div>
        {!whole && !(a.source === "spotter" && !a.description) && (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-expanded={expanded}
            aria-controls={textId}
            className="mt-2 inline-flex items-center text-[0.8125rem] font-medium text-[color-mix(in_srgb,var(--color-accent)_70%,var(--color-ink))] hover:underline pointer-coarse:min-h-11"
          >
            {expanded ? t("Show less") : safety && !first ? t("Full text and safety instructions") : t("Full text")}
          </button>
        )}
        {link && (
          <a href={link} target="_blank" rel="noopener noreferrer" className="mt-1 block text-[0.8125rem] font-medium text-[color-mix(in_srgb,var(--color-accent)_70%,var(--color-ink))] hover:underline pointer-coarse:min-h-11">
            {t("Open the product on {site}", { site: new URL(link).hostname.replace(/^www\./, "") })} ↗
          </a>
        )}
        {/* The sheet's own lines name the agency; which of its offices it was matters least. */}
        {whole && <p className="mt-3 text-xs text-ink-3">{a.sender}</p>}
      </div>

      {/* After what the warning says and what to do: an estimate never pushes that down. */}
      {(eta != null || soon) && (
        <div className="mt-3 border-t border-line pt-3">
          <h3 className="label">{loc.name}</h3>
          <p className="mt-0.5 text-sm font-medium text-ink">{anyMinute(eta != null ? clock(now + eta * 60_000) : null, t, eta == null || isSoon(coverageOf(a, loc, own) !== "outside", eta))}</p>
          {eta != null && <p className="mt-0.5 text-xs text-ink-2">{t("Our estimate from the storm's motion in the warning.")}</p>}
        </div>
      )}

      {path.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h4 className="label">{t("In the path")}</h4>
          <p className="mt-0.5 text-[0.8125rem] text-ink">{townsIntro(timed, t)}</p>
          <ul className="mt-1.5 space-y-1">
            {path.slice(0, MAX_TOWNS).map((town) => (
              <li key={`${town.name}|${town.lat}|${town.lon}`} className="flex flex-wrap items-baseline justify-between gap-x-3 text-[0.8125rem]">
                <span className="min-w-0 font-medium break-words text-ink">{town.name}</span>
                <span className={cn("tabular", town.here ? "font-semibold text-ink" : "text-ink-2")}>{townTime(town, clock(town.at), t)}</span>
              </li>
            ))}
          </ul>
          {path.length > MAX_TOWNS && <p className="mt-1 text-[0.8125rem] text-ink-2">{t("and {n} more", { n: path.length - MAX_TOWNS })}</p>}
          <p className="mt-1.5 text-[0.8125rem] font-medium text-ink">{everywhere(t)}</p>
        </div>
      )}

      <InThisWarning alert={a} />
    </div>
  );
}

const loadCame = () => import("../history/what-came").then((m) => m.WhatCameLines);

/** What came of a warning that's over, in a replay. Its code comes with the first one that's opened. */
function Came({ warning }: { warning: WarningKey }) {
  const t = useT();
  const { Part, failed } = usePart(loadCame, true);
  return (
    <div className="mt-3 border-t border-line pt-3">
      <h4 className="label">{t("What was reported inside it")}</h4>
      {Part ? <Part warning={warning} /> : failed && <p className="mt-1 text-[0.8125rem] text-caution">{t("This couldn't be loaded. Check your connection.")}</p>}
    </div>
  );
}

/** What NWS storm reports (spotters, chasers, emergency managers, the public) say inside the warning. */
function SpotterReports({ r, now }: { r: AlertReports; now: number }) {
  const fmt = useFormat();
  const t = useT();
  const value = (x: AlertReports["reports"][number]) => {
    const m = reportMagnitude(x);
    if (!m) return null;
    if (m.kind === "length") return fmt.precip(m.mm);
    if (m.kind === "speed") return fmt.wind(m.ms);
    if (m.kind === "rating") return m.text;
    return `${m.value}${m.unit ? ` ${m.unit.toLowerCase()}` : ""}`;
  };
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="label">
        {!r.reports.length
          ? t(now < LSR_SINCE ? "Storm reports don't go back this far." : "No storm reports inside this warning yet")
          : r.spotters
            ? t("Storm reports in this warning: {n}, {spotters} from trained spotters and officials", { n: r.reports.length, spotters: r.spotters })
            : t("Storm reports in this warning: {n}", { n: r.reports.length })}
      </p>
      {r.reports.length > 0 && (
        <ul className="mt-1.5 space-y-1.5">
          {r.reports.slice(0, 6).map((x) => {
            const v = value(x);
            return (
              <li key={x.id} className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                <span className="min-w-0">
                  <span className="font-medium text-ink">{t(reportTitle(x.typeText))}</span>
                  {v && <span className="text-ink-2"> · {v}</span>}
                  <span className="block text-xs text-ink-3">
                    {[placeName(x.place), x.source ? t(sourceLabel(x.source)) : null].filter(Boolean).join(" · ")}
                    {isSpotterSource(x.source) ? " ✓" : ""}
                  </span>
                </span>
                <span className="shrink-0 text-xs text-ink-3 tabular">{timeAgo(Date.parse(x.time), now, t)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
