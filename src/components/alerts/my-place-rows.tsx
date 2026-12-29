"use client";

import { Crosshair, MapPin, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useGeolocate } from "@/hooks/use-geolocate";
import { useNow } from "@/hooks/use-now";
import { alsoShown, type MyPlace } from "@/lib/alerting/my-place";
import { trueTime } from "@/lib/feeds/true-time";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { useUsOnly } from "@/lib/native/us-only";
import { isSameSpot } from "@/lib/same-spot";
import { agoInText } from "@/lib/time";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore, type AppLocation } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { Button } from "../ui/button";
import { Toggle } from "../ui/toggle";
import { Told } from "../ui/told";
import { changeAlerts, isSilent } from "./notify-me";
import { useArrival, useWarned } from "./use-warned";

const DAY_MS = 86_400_000;
type Place = Omit<MyPlace, "at" | "adopted">;

/** Makes a place one's own (lib/alerting/my-place). */
const makeMine = ({ name, lat, lon, country, source }: Place) => useMyPlaceStore.setState({ home: { name, lat, lon, ...(country && { country }), source, at: Date.now() } });

/**
 * The place somebody is warned for, by its name, with the way to another one; and whether the town on the screen counts
 * too. `own`: null while there's only the example; without `at` it's the one that would be taken.
 */
export function MyPlaceRows({ own, waiting }: { own: (Place & { at: number | null }) | null; waiting: boolean }) {
  const t = useT();
  const settings = useAlertsStore((s) => s.settings);
  const mine = useMyPlaceStore();
  const now = useNow(60_000);
  const [choosing, setChoosing] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // From Daily's "Change" the choice is open at once.
  useArrival(box, "#my-place", true, () => setChoosing(true));
  const { text, lacks } = useWarned();
  const usOnly = useUsOnly((s) => s.usOnly);
  /** The place that wasn't taken: nobody warns there. */
  const [refused, setRefused] = useState<string | null>(null);
  const [told, setTold] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useId();
  const name = own && (own.name === NAMELESS ? t("My location") : own.name);
  const seen = own?.source === "gps" && own.at != null ? trueTime(own.at) : null;

  const take = (place: Place) => {
    if (isSilent(place)) return setRefused(place.name);
    setRefused(null);
    makeMine(place);
    if (!settings.watchCurrent) changeAlerts({ watchCurrent: true });
    setTold(t("Warnings are for {place} now.", { place: place.name === NAMELESS ? t("My location") : place.name }));
    setChoosing(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={box} tabIndex={-1} className="scroll-mt-20 outline-none">
      <Told>{told}</Told>
      <Toggle
        label={name ? t("Warnings for {place}", { place: name }) : t("Warnings for your own place")}
        checked={settings.watchCurrent}
        onChange={(watchCurrent) => (watchCurrent ? changeAlerts({ watchCurrent }) : useAlertsStore.getState().setSettings({ watchCurrent }))}
        waiting={waiting ? t("Waiting for a place to watch") : null}
      />
      {own && settings.watchCurrent && (
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
          <p className="note min-w-0 flex-1 basis-40">
            {own.source === "gps"
              ? seen != null && now - seen > DAY_MS
                ? t("Where this device was {ago}. It follows you only while the app is open.", { ago: agoInText(seen, now, t) })
                : t("It follows you while the app is open. Looking at another town doesn't change it.")
              : t("Looking at another town doesn't change this.")}
          </p>
          <Button ref={button} size="sm" aria-expanded={choosing} aria-controls={list} aria-label={t("Change the place you're warned for")} onClick={() => setChoosing((c) => !c)}>
            {t("Change")}
          </Button>
        </div>
      )}
      <div id={list}>{choosing && own && <Choices own={own} onTake={take} />}</div>
      <p role="status" className="note text-ink not-empty:pb-2.5">
        {refused ? (usOnly ? t("{place} wasn't set as your place: in this version of the app, notifications come only for warnings of the US.", { place: refused }) : t("{place} wasn't set as your place: notifications come only for warnings of the US and Canada.", { place: refused })) : ""}
      </p>
      {settings.watchCurrent && (
        <Toggle label={t("Also for the town I'm looking at")} checked={alsoShown(settings, mine)} onChange={(follow) => useMyPlaceStore.setState({ follow })} />
      )}
      {settings.enabled && lacks !== "unknown" && text && <p className="note pt-1 pb-2.5 text-ink">{text}</p>}
    </div>
  );
}

/** The town on the screen, the saved ones, where the device is, or any other by the search. */
function Choices({ own, onTake }: { own: Place; onTake: (place: Place) => void }) {
  const t = useT();
  const shown = useAppStore((s) => s.location);
  const saved = useAlertsStore((s) => s.places);
  const searching = useAppStore((s) => !!s.paletteOpen);
  const { locate, state, error } = useGeolocate();
  /** What was on the screen when the search was opened from here. */
  const from = useRef<AppLocation | null>(null);
  useEffect(() => {
    if (searching || !from.current) return;
    const { location } = useAppStore.getState();
    const chosen = location !== from.current;
    from.current = null;
    if (chosen) onTake(location);
  }, [searching, onTake]);
  const others = [...(isExample(shown) ? [] : [shown]), ...saved.map((p) => ({ ...p, source: "search" }))].filter((p, i, all) => !isSameSpot(p, own) && all.findIndex((q) => isSameSpot(p, q)) === i);
  return (
    <div className="pb-2.5">
      <ul className="flex flex-wrap gap-2">
        {others.map((p) => (
          <li key={`${p.lat},${p.lon}`}>
            <Button size="sm" className="h-auto min-h-8 whitespace-normal" onClick={() => onTake(p)}>
              <MapPin className="size-4 shrink-0" aria-hidden />
              {p.name === NAMELESS ? t("My location") : p.name}
            </Button>
          </li>
        ))}
        {own.source !== "gps" && shown.source !== "gps" && (
          <li>
            <Button size="sm" disabled={state === "locating"} onClick={() => void locate().then((there) => there && onTake(useAppStore.getState().location))}>
              <Crosshair className="size-4 shrink-0" aria-hidden />
              {t("My location")}
            </Button>
          </li>
        )}
        <li>
          <Button
            size="sm"
            onClick={() => {
              from.current = shown;
              useAppStore.getState().setPaletteOpen(true);
            }}
          >
            <Search className="size-4 shrink-0" aria-hidden />
            {t("Another town")}
          </Button>
        </li>
      </ul>
      <p role="status" className="note not-empty:mt-2">
        {state === "locating" ? t("Finding your location…") : error ? t(error) : ""}
      </p>
    </div>
  );
}
