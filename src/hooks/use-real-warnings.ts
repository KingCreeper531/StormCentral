"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AlertsResponse } from "@/lib/api/types";
import { moment } from "@/lib/device-clock";
import { checkReal, heard, realOnes, standing, uncheckedPlaces, wholePlaces, type Answer, type CheckedPlace, type RealCheck, type RealWarning } from "@/lib/real-warnings";
import { onTold } from "@/lib/warning-told";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { askLocalAlerts, qk } from "./queries";
import { onNewAlert } from "./new-alerts";

const EVERY_MS = 60_000;
/** After one that failed. */
const AGAIN_MS = 10_000;
const LOOK_MS = 1_000;
/** A question that never ends (a phone that lost its signal) doesn't hold up the next. */
const GIVE_UP_MS = 15_000;

const keyOf = (p: { lat: number; lon: number }) => qk.localAlerts(p).join();
export interface MoreKnown {
  /** Warnings that run for days, which don't count as one for `check`. */
  beside: readonly RealWarning[];
  /** All that count as one, the most serious first. */
  counted: readonly RealWarning[];
  /** Places (`placeKey`) whose newest list is recent and whole. */
  whole: readonly string[];
  /** Names of saved places the weather service doesn't cover. */
  unchecked: readonly string[];
}
const idsOf = (w: RealWarning) => (w.others ?? []).map((o) => o.id).join();
const saysOf = ({ beside, counted, whole, unchecked }: MoreKnown) => JSON.stringify([beside.map((w) => [keyOf(w.place), w.alert.id]), counted.map((w) => [keyOf(w.place), w.alert.id, w.place.selected, idsOf(w)]), whole, unchecked]);
const same = (a: RealCheck, b: RealCheck) => a.kind === b.kind && (a.kind !== "real" || b.kind !== "real" || (a.alert.id === b.alert.id && keyOf(a.place) === keyOf(b.place) && a.place.selected === b.place.selected && idsOf(a) === idsOf(b)));

/**
 * Whether there is a real warning for the selected place, one's own or a saved one, asked for every minute while this is on screen
 * and at once when the page's own list has something new or a warning's notification comes up. Also with notifications off: what matters is that somebody cares
 * about the place. What it learns goes into the page's own lists, so a new warning is on the page without waiting for its turn.
 *
 * `shown`: the place of a warning that's on the screen. It goes on being asked for when the phone has moved on to another
 * town: else nobody would hear that it's over.
 *
 * `ask` asks now and says what came out. `more` has what isn't about whether there is one.
 */
export function useRealWarnings(maxAge: number, shown?: CheckedPlace): { check: RealCheck; more: MoreKnown; ask: () => Promise<RealCheck> } {
  const client = useQueryClient();
  const loc = useAppStore((s) => s.location);
  const saved = useAlertsStore((s) => s.places);
  const home = useMyPlaceStore((s) => s.home);
  const places = useMemo<CheckedPlace[]>(() => {
    const here = { name: loc.name, lat: loc.lat, lon: loc.lon, country: loc.country, selected: true };
    const list = [here, ...[...(home ? [home] : []), ...saved].filter((p, i, all) => keyOf(p) !== keyOf(here) && all.findIndex((q) => keyOf(q) === keyOf(p)) === i).map(({ name, lat, lon, country }) => ({ name, lat, lon, country, selected: false }))];
    return !shown || list.some((p) => keyOf(p) === keyOf(shown)) ? list : [...list, { ...shown, selected: false }];
  }, [loc.name, loc.lat, loc.lon, loc.country, home, saved, shown]);

  const answers = useRef(new Map<string, Answer>());
  const asking = useRef<ReturnType<typeof moment> | null>(null);
  const askedAt = useRef<ReturnType<typeof moment> | null>(null);
  const failed = useRef(false);
  const writing = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const latest = useRef({ places, maxAge });
  useEffect(() => {
    latest.current = { places, maxAge };
  });

  const [check, setCheck] = useState<RealCheck>({ kind: "asking" });
  const [more, setMore] = useState<MoreKnown>({ beside: [], counted: [], whole: [], unchecked: [] });
  const look = useCallback(() => {
    const asked = latest.current.places.map((place) => ({ place, answer: answers.current.get(keyOf(place)) }));
    const at = { now: moment(), maxAge: latest.current.maxAge };
    const other: MoreKnown = { beside: standing(asked), counted: realOnes(asked), whole: wholePlaces(asked, at), unchecked: uncheckedPlaces(asked) };
    setMore((before) => (saysOf(before) === saysOf(other) ? before : other));
    const now = checkReal(asked, { ...at, askingSince: asking.current });
    setCheck((before) => (same(before, now) ? before : now));
    return now;
  }, []);

  const ask = useCallback(async () => {
    running.current ??= (async () => {
      asking.current = askedAt.current = moment();
      const signal = AbortSignal.timeout(GIVE_UP_MS);
      const done = await Promise.all(
        latest.current.places.map(async (place) => {
          const at = moment();
          const take = (data: AlertsResponse) => {
            answers.current.set(keyOf(place), heard(answers.current.get(keyOf(place)), data, at));
            writing.current = true;
            client.setQueryData(qk.localAlerts(place), data);
            writing.current = false;
            // Not after the slowest of ten places: this one may have the warning.
            look();
          };
          try {
            const data = await askLocalAlerts(client, place, { signal, anew: true, late: take });
            take(data);
            // Only a part of the list: asked again soon, like one that didn't come.
            return !data.partial && !data.from;
          } catch {
            return false;
          }
        }),
      );
      failed.current = done.includes(false);
      asking.current = null;
      running.current = null;
    })();
    await running.current;
    return look();
  }, [client, look]);

  // A new place is one nothing is known of yet.
  const key = places.map(keyOf).join(" ");
  useEffect(() => {
    void ask();
  }, [ask, key]);

  useEffect(() => {
    const tick = setInterval(() => {
      const [last, now] = [askedAt.current, moment()];
      const missing = latest.current.places.some((p) => !answers.current.has(keyOf(p)));
      const wait = failed.current || missing ? AGAIN_MS : EVERY_MS;
      if (!running.current && (!last || Math.max(now.own - last.own, now.even - last.even) >= wait || now.own < last.own - LOOK_MS)) void ask();
      look();
    }, LOOK_MS);
    const now = () => {
      if (document.visibilityState === "visible") void ask();
    };
    const stop = onNewAlert(client, () => !writing.current && void ask());
    // A notification is up. A question that was on its way may be from before its warning; and when the weather service's list
    // hasn't got it yet, it's asked again soon.
    const stopTold = onTold(() => {
      void Promise.resolve(running.current)
        .then(ask)
        .then((found) => {
          if (found.kind !== "real") failed.current = true;
        });
    });
    document.addEventListener("visibilitychange", now);
    window.addEventListener("online", now);
    return () => {
      clearInterval(tick);
      stop();
      stopTold();
      document.removeEventListener("visibilitychange", now);
      window.removeEventListener("online", now);
    };
  }, [ask, look, client]);

  return { check, more, ask };
}
