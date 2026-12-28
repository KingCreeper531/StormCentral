/** The code that reads flood warnings (lib/rivers) and statements (lib/statement-headline), once the first one is there: until then they go by their plain names. */
import { useEffect, useSyncExternalStore } from "react";
import type { WeatherAlert } from "./api/types";
import type { Translator } from "./i18n/core";
import { eventName } from "./i18n/nws-events";

type Rivers = typeof import("./alert-words");
type Read = Pick<WeatherAlert, "event"> & Partial<Pick<WeatherAlert, "description" | "sent">>;
const told = new Set<() => void>();
let part: Rivers | undefined;
let asked: Promise<unknown> | undefined;
export const loadRivers = () =>
  (asked ??= import("./alert-words").then(
    (m) => ((part = m), told.forEach((tell) => tell())),
    // The next page or list with one asks again.
    () => (asked = undefined),
  ));

const listen = (tell: () => void) => (told.add(tell), () => void told.delete(tell));
/** Asks for it when one of these is a flood warning or a statement, and draws again once it's here. */
export function useRivers(alerts: readonly Read[]) {
  const wanted = alerts.some((a) => (a.event === "Flood Warning" || a.event === "Special Weather Statement") && a.description);
  useEffect(() => void (wanted && loadRivers()), [wanted]);
  return useSyncExternalStore(listen, () => part, () => undefined);
}

const readable = (a: Read): a is WeatherAlert => !!a.description;
/** "Major flooding forecast: Passaic River at Pine Brook", or the name as it is. */
export const withRiver = (name: string, a: Read, t: Translator) => (part && readable(a) ? part.withRiver(name, a, t) : name);
/** It names one river, whose line the map lights (map/layers/river-layer). */
export const namesRiver = (a: Read) => !!part && readable(a) && !!part.riverOf(a);
/** What stands under that: the warning's official name, when it's highest, and what that means. Null where it isn't known. */
export function floodMeaning(a: Read, now: number, t: Translator) {
  const under = part && readable(a) && part.underName(a, now, t);
  return under ? `${eventName(t.lang, a.event)}. ${under}` : null;
}
/** "Patchy black ice this morning", under a Special Weather Statement's name. */
export const statementMeaning = (a: Read, t: Translator) => part?.statementMeaning(a, t) ?? null;
