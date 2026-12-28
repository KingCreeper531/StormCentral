"use client";

import { ChevronDown } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { whenLine } from "@/lib/alert-when";
import { codesOf, howDrawn, placesOf, type Everything, type Places, type WarningGroup } from "@/lib/all-warnings";
import type { WeatherAlert } from "@/lib/api/types";
import { listOf, placeOf } from "@/lib/auto-outlook/words";
import { distanceToGeometryKm } from "@/lib/geo";
import { alertName } from "@/lib/i18n/alert-name";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS } from "@/lib/nearby-reports";
import { US_STATES } from "@/lib/us-states";
import { PROVINCES } from "@/lib/us-states-in-text";
import { partsOf } from "@/lib/us-state-at";
import { cn } from "@/lib/utils";
import { HazardSwatch } from "./alert-list";
import type { RadarData } from "./use-radar-data";

export { everything } from "@/lib/all-warnings";

/** Too small to have a north and a south, or a string of islands. */
const WHOLE = new Set(["DC", "DE", "RI", "HI", "PR", "VI", "GU", "MP", "AS"]);
const nameOf = (code: string, t: Translator) => (code === "DC" ? "Washington, D.C." : t(US_STATES[code] ?? PROVINCES[code]!));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Northern Virginia and most of Maryland", "Off southern Alaska"; for Canada its own names of the areas, with the province. */
export function areaLine(a: WeatherAlert, t: Translator): string {
  const zones = a.areaDesc.split(";").map((z) => z.trim()).filter(Boolean);
  if (zones.length) return a.source === "eccc" ? [codesOf(a).join("/"), zones.join(", ")].filter(Boolean).join(": ") : zones.join("; ");
  if (!a.geometry) return upper(t("no outline"));
  const how = howDrawn(a);
  const parts = partsOf(a, how);
  if (!parts.length) return t("Islands in the western Pacific");
  const place = listOf(parts.map(({ code, part }) => (part && !WHOLE.has(code) ? placeOf({ states: [{ code, part }] }, t) : nameOf(code, t))), t);
  // Spanish joins "a el": "frente al sur de Maine y al este de Nuevo Hampshire".
  return upper(how === "sea" ? t("off {place}", { place }).replace(/\ba el /, "al ").replace(/(, | y )el /g, "$1al ") : place);
}

/** "12 warnings in 13 states: AK, CA, CT", "9 warnings off Alaska"; without `at` only how many. */
export function groupLine({ warnings, sea }: WarningGroup, at: Places | null, t: Translator): string {
  const count = t.plural(warnings.length, "{n} warning", "{n} warnings");
  if (!at) return count;
  const lying = (place: string) => ` ${sea ? t("off {place}", { place }) : t("in {place}", { place })}`;
  if (at.only) return count + lying(nameOf(at.only, t));
  const kinds = [at.states && t.plural(at.states, "{n} state", "{n} states"), at.provinces && t.plural(at.provinces, "{n} province", "{n} provinces"), at.dc && "Washington, D.C."].filter(Boolean) as string[];
  const place = listOf(kinds, t);
  const codes = [...at.codes, ...(at.elsewhere ? [t("islands in the western Pacific")] : [])].join(", ");
  return `${count}${place && lying(place)}: ${codes}`;
}

/** The letters come a moment after the rest: they're read off the areas' outlines. */
function GroupLine({ group }: { group: WarningGroup }) {
  const t = useT();
  const ready = useDeferredValue(true, false);
  const at = useMemo(() => (ready ? placesOf(group) : null), [ready, group]);
  return groupLine(group, at, t);
}

/** As many are drawn at first: more are a tap away. */
const AT_FIRST = 40;

/** The areas of an open group, the nearest first. */
function Areas({ group, data: { loc: near, now, warningZone }, selectedId, onFocus }: { group: WarningGroup; data: RadarData; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const fmt = useFormat();
  const [whole, setWhole] = useState(false);
  const rows = useMemo(
    () => group.warnings.map((a) => ({ a, km: a.geometry ? distanceToGeometryKm(a.geometry, near) : null })).sort((x, y) => (x.km ?? Infinity) - (y.km ?? Infinity)),
    [group, near],
  );
  return (
    <ul className="border-t border-line bg-surface-2/40">
      {(whole ? rows : rows.slice(0, AT_FIRST)).map(({ a, km }) => {
        const selected = a.id === selectedId;
        return (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onFocus(a)}
              aria-current={selected ? "true" : undefined}
              className={cn("block w-full border-l-2 py-2 pr-4 pl-8 text-left transition-colors md:pr-6 md:pl-10 pointer-coarse:min-h-11", selected ? "border-accent bg-surface-2" : "border-transparent hover:bg-surface-2")}
            >
              <span className="line-clamp-2 text-[0.8125rem] leading-5 text-ink">{areaLine(a, t)}</span>
              <span className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs text-ink-3 tabular">
                <span>{whenLine(a, warningZone, now, t)}</span>
                {km != null && <span>{km ? t("{distance} away", { distance: fmt.distanceKm(km) }) : t("Over your location")}</span>}
              </span>
            </button>
          </li>
        );
      })}
      {!whole && rows.length > AT_FIRST && (
        <li>
          <button type="button" onClick={() => setWhole(true)} className="w-full py-2.5 pr-4 pl-[2.125rem] text-left text-[0.8125rem] font-medium text-accent md:pl-[2.625rem] hover:underline pointer-coarse:min-h-11">
            {t("Show all {n}", { n: rows.length })}
          </button>
        </li>
      )}
    </ul>
  );
}

/**
 * What stands under the storms' squares in "All US" (near the border "US and Canada"): the other warnings by their kind,
 * how many watches and advisories there are, and what the list can't tell. `instead`: why nobody can say that there are no
 * storms' warnings; `silent`: that's said above already.
 */
export function AllWarnings({ data: d, all, instead, silent, selectedId, onFocus }: { data: RadarData; all: Everything; instead: string | null; silent: boolean; selectedId: string | null; onFocus: (a: WeatherAlert) => void }) {
  const t = useT();
  const [open, setOpen] = useState<string | null>(null);
  const { canada } = d.alerts;
  const both = canada?.known;
  const sure = all.count != null;
  const { watches, advisories, statements } = all.also;
  const also = [watches && t.plural(watches, "{n} watch", "{n} watches"), advisories && t.plural(advisories, "{n} advisory", "{n} advisories"), statements && t.plural(statements, "{n} statement", "{n} statements")].filter(Boolean) as string[];
  const note = {
    whole: canada && !both ? t("Not all of Canada's warnings could be checked yet. Some may be missing here.") : null,
    some: t("This list may be old, or miss some warnings. Trying again automatically."),
    failed: t("The other kinds of warnings couldn't be loaded. Trying again automatically."),
    off: t("The other kinds of warnings aren't loaded: they're switched off under Layers, at \"NWS warnings\"."),
    loading: null,
  }[all.known === "some" && !all.groups.length ? "failed" : all.known];
  // "No tornado… warnings right now", and right under it what there is: on a phone every line counts.
  const plain = !all.squares.length && !silent && !instead && sure && all.groups.length > 0;
  return (
    <>
      {!all.squares.length && !silent && (
        <p role="status" className="px-4 pt-3 text-[0.8125rem] leading-5 text-ink-2 md:px-6">
          {instead ?? (both ? t("No tornado, severe thunderstorm or flash flood warnings in the US or Canada right now.") : t("No tornado, severe thunderstorm or flash flood warnings in the US right now."))}
        </p>
      )}
      {all.known === "loading" && (
        <p role="status" className="label px-4 pt-3 pb-1 md:px-6">
          {t("Loading the other kinds of warnings")}
        </p>
      )}
      {note && (
        <p role="status" className="px-4 pt-3 text-xs text-ink-3 md:px-6">
          {note}
        </p>
      )}
      {(all.groups.length > 0 || sure) && (
        <section className="pt-3">
          <h3 className={plain ? "sr-only" : "px-4 pb-1.5 text-xs font-medium text-ink-2 md:px-6"}>
            {!all.groups.length ? t("No other kinds of warnings right now.") : sure ? t("Other warnings ({n})", { n: all.others }) : t("Other warnings")}
          </h3>
          <ul className="divide-y divide-line border-y border-line empty:hidden">
            {all.groups.map((group) => {
              const shown = open === group.event;
              return (
                <li key={group.event}>
                  <button type="button" aria-expanded={shown} onClick={() => setOpen(shown ? null : group.event)} className="flex w-full gap-2.5 py-2.5 pr-4 pl-4 text-left transition-colors hover:bg-surface-2 md:px-6">
                    <HazardSwatch color={group.warnings[0]!.color} className="mt-1.5" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[0.8125rem] leading-5 font-semibold text-ink">{alertName(t.lang, group.warnings[0]!)}</span>
                      <span className="block text-xs leading-[1.125rem] text-ink-2 tabular">
                        <GroupLine group={group} />
                      </span>
                    </span>
                    <ChevronDown className={cn("mt-1 size-4 shrink-0 text-ink-3 transition-transform", shown && "rotate-180")} aria-hidden />
                  </button>
                  {shown && <Areas group={group} data={d} selectedId={selectedId} onFocus={onFocus} />}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {sure && also.length > 0 && <p className="px-4 pt-3 text-xs text-ink-3 md:px-6">{t("Also in effect: {list}.", { list: listOf(also, t) })}</p>}
      <p className="label px-4 py-3 empty:hidden md:px-6">
        {[
          sure && (both ? t("Every warning of the National Weather Service and Environment Canada in effect right now.") : t("Every warning of the National Weather Service in effect right now.")),
          all.others > 0 && t("One warning can cover many counties."),
          all.squares.length > 0 &&
            (canada
              ? t("Reports are NWS local storm reports from the last {n} hours, from the US side only.", { n: LSR_HOURS })
              : t("Reports are NWS local storm reports from the last {n} hours (trained spotters, chasers, emergency managers).", { n: LSR_HOURS })),
        ]
          .filter(Boolean)
          .join(" ")}
      </p>
    </>
  );
}
