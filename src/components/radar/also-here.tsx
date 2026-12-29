"use client";

import { useSyncExternalStore } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { whenLine } from "@/lib/alert-when-line";
import { hasEnded, sameWarning } from "@/lib/alerts";
import type { PlaceZone } from "@/lib/clock";
import { geometryContains } from "@/lib/geo";
import { nameInFull } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { tapped, type Tapped } from "@/lib/tapped";
import { thePainter } from "@/lib/zones/painter";
import { HazardSwatch } from "./alert-list";

/** An alert for whole zones by its zones, any other by its outline: a press beside a storm's takes all within a finger's width. */
function holds(a: WeatherAlert, { lat, lng }: Tapped["at"]): boolean {
  // The map counts on past the date line.
  const at = { lat, lon: ((((lng + 180) % 360) + 360) % 360) - 180 };
  // Null: too near a border to tell.
  return a.area ? thePainter()?.holds(a, at) !== false : !a.geometry || geometryContains(a.geometry, at);
}

/** What a tapped alert is by now: itself, or what the office has sent in its place. `taken`: what stands for another one already. */
function nowOf(tap: Tapped, id: string, taken: readonly (WeatherAlert | undefined)[]): WeatherAlert | undefined {
  const still = tap.alerts.find((a) => a.id === id);
  const old = tap.was.find((a) => a.id === id);
  if (still || !old) return still;
  return (
    tap.alerts.find((a) => a.references?.includes(id) || sameWarning(a, old)) ??
    tap.alerts.find((a) => a.event === old.event && a.sender === old.sender && !tap.was.some((b) => b.id === a.id) && !taken.includes(a) && holds(a, tap.at))
  );
}

/** What else holds where the map was tapped, each in its newest version. Nothing for an alert that wasn't opened there. */
export function othersHere(tap: Tapped | undefined, alert: WeatherAlert, now: number): WeatherAlert[] {
  if (!tap) return [];
  const ids = [...new Set(tap.ids)];
  const newest: (WeatherAlert | undefined)[] = [];
  for (const id of ids) newest.push(nowOf(tap, id, newest));
  const self = ids.findIndex((id, i) => id === alert.id || newest[i]?.id === alert.id || alert.references?.includes(id));
  if (self < 0) return [];
  return [...new Set(newest)].filter((a) => a !== undefined).filter((a) => a.id !== alert.id && a !== newest[self] && !hasEnded(a, now) && holds(a, tap.at));
}

const last = () => tapped.last;
function listen(told: () => void) {
  tapped.told = told;
  return () => {
    if (tapped.told === told) tapped.told = undefined;
  };
}

/** The other warnings, watches and advisories where the map was tapped, each to be opened. */
export function AlsoHere({ alert, now, timeZone }: { alert: WeatherAlert; now: number; timeZone: PlaceZone }) {
  const t = useT();
  const tap = useSyncExternalStore(listen, last, last);
  const others = othersHere(tap, alert, now);
  // Only for what was opened by that tap.
  const abroad = tap?.ids.some((id) => id === alert.id || nowOf(tap, id, [])?.id === alert.id) ? tap.abroad : undefined;
  if (!others.length && !abroad) return null;
  const show = (id: string) => {
    tap!.open(id);
    // The button is gone with the press. Where the page doesn't take the keyboard to the new one (Pro), it stays in this list.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>("[data-also-here] button")?.focus({ preventScroll: true });
    });
  };
  return (
    <div data-also-here className="mt-3 border-t border-line pt-2">
      <h4 className="label">{t("Also where you tapped")}</h4>
      <ul>
        {others.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => show(a.id)} className="flex w-full items-start gap-2 py-1.5 text-left text-sm leading-5 text-ink hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center">
              <HazardSwatch color={a.color} event={a.event} className="mt-1.5 pointer-coarse:mt-0" />
              <span className="min-w-0">
                <span className="font-medium">{nameInFull(a, t)}</span> <span className="text-ink-2">{whenLine(a, timeZone, now, t)}</span>
              </span>
            </button>
          </li>
        ))}
        {abroad && (
          <li>
            <button type="button" onClick={abroad.open} className="py-1.5 text-left text-sm leading-5 font-medium text-ink hover:underline pointer-coarse:min-h-11">
              {t("{country} has a warning here too", { country: new Intl.DisplayNames([t.locale], { type: "region" }).of(abroad.country)! })}
            </button>
          </li>
        )}
      </ul>
    </div>
  );
}
