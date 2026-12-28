"use client";

import { useSyncExternalStore } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { whenLine } from "@/lib/alert-when-line";
import { hasEnded } from "@/lib/alerts";
import type { PlaceZone } from "@/lib/clock";
import { nameInFull } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { tapped, type Tapped } from "@/lib/tapped";
import { HazardSwatch } from "./alert-list";

/** What else holds where the map was tapped, each in its newest version. Nothing for an alert that wasn't opened there. */
export function othersHere(tap: Tapped | undefined, alert: WeatherAlert, now: number): WeatherAlert[] {
  const self = (id: string) => id === alert.id || !!alert.references?.includes(id);
  if (!tap?.ids.some(self)) return [];
  const found = tap.ids.flatMap((id) => (self(id) ? [] : (tap.alerts.find((a) => a.id === id) ?? tap.alerts.find((a) => a.references?.includes(id)) ?? [])));
  return [...new Set(found)].filter((a) => a.id !== alert.id && !a.references?.includes(alert.id) && !hasEnded(a, now));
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
  if (!others.length) return null;
  const show = (id: string) => {
    tap!.open(id);
    // The button is gone with the press. Where the page doesn't take the keyboard to the new one (Pro), it stays in this list.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLElement>("[data-also-here] button")?.focus({ preventScroll: true });
    });
  };
  return (
    <div data-also-here className="mt-3 border-t border-line pt-2">
      <h4 className="label">{t("Also here")}</h4>
      <ul>
        {others.map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => show(a.id)} className="flex w-full items-start gap-2 py-1.5 text-left text-sm leading-5 text-ink hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center">
              <HazardSwatch color={a.color} className="mt-1.5 pointer-coarse:mt-0" />
              <span className="min-w-0">
                <span className="font-medium">{nameInFull(a, t)}</span> <span className="text-ink-2">{whenLine(a, timeZone, now, t)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
