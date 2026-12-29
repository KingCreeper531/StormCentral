"use client";

import { Bell, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { usePart } from "@/hooks/use-part";
import { useThisDevice } from "@/hooks/use-this-device";
import { nobodyWarns } from "@/lib/abroad-words";
import { subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { placesFor, type MyPlace } from "@/lib/alerting/my-place";
import { watchedPlaces } from "@/lib/alerting/watch";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { NAMELESS } from "@/lib/nameless";
import { outsideUs } from "@/lib/outside-us";
import { isNativeApp } from "@/lib/platform";
import { isApple } from "@/lib/push/device";
import { hintDue } from "@/lib/push/visits";
import { isSameSpot } from "@/lib/same-spot";
import { cn } from "@/lib/utils";
import { MAX_PLACES, useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { useMyPlaceStore } from "@/store/my-place-store";
import { usePlaceName } from "../shell/place-header";
import { Button, buttonClass, IconButton } from "../ui/button";
import Link from "../ui/link";

const KEY = "stormcentral:warn-line";
/** Towns whose offer was closed: the last few. */
const KEPT = 20;
interface Closed {
  /** The offer to turn warnings on. */
  on?: boolean;
  /** The offer to be warned there too, by town. */
  towns?: string[];
}
function readClosed(): Closed {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Closed | null;
    return { on: c?.on === true, towns: Array.isArray(c?.towns) ? c.towns : [] };
  } catch {
    return {};
  }
}
const spot = (p: { lat: number; lon: number }) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`;

/** Its button, with all that turning warnings on takes. It comes once the line is there. */
const loadTurnOn = () => import("./warn-line-on").then((m) => m.TurnOn);

const phone = () => /iPhone|iPod|Android.*Mobile/.test(navigator.userAgent);
const computer = () => navigator.maxTouchPoints < 2 && !/Android/.test(navigator.userAgent);
const noSubscribe = () => () => {};
/** The page moved under a finger is worse than no line: the town that somebody was using the page with as this code came has none, until the next time. */
const late = typeof navigator !== "undefined" && navigator.userActivation?.hasBeenActive ? spot(useAppStore.getState().location) : null;

/**
 * On Daily, under everything about warnings, storms and the temperature: the way to be warned on this device, for whom
 * nobody warns yet; and with warnings on, that the town on the screen isn't one of them, with the way to add it. It names
 * the place, and says only what is true on this device. Gone once it's done or closed, and where notifications are refused:
 * the settings say then how to allow them.
 *
 * `below`: in the page rather than in the opening.
 */
export function WarnLine({ below = false }: { below?: boolean }) {
  const home = useMyPlaceStore((s) => s.home);
  const own = useAlertsStore((s) => s.hydrated && s.settings.enabled && s.settings.watchCurrent) ? home : undefined;
  const [telling, setTelling] = useState(updated);
  const permission = useSyncExternalStore((cb) => subscribePermission(cb), webPermission, () => "default" as const);
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const here = useAppStore((s) => spot(s.location));
  if ((own?.adopted || telling) && own && here !== late && (native || permission === "granted") && !nobodyWarns(own))
    return (
      <Updated
        name={own.name}
        below={below}
        onRead={() => {
          toldOnce();
          setTelling(true);
        }}
        onClose={() => {
          toldOnce();
          updated = false;
          setTelling(false);
        }}
      />
    );
  return <Offers below={below} />;
}

/** It has been said in this visit, and stands until it's closed or the visit ends. */
let updated = false;
/** Nobody hears it a second time. */
function toldOnce() {
  updated = true;
  const home = { ...useMyPlaceStore.getState().home } as MyPlace;
  delete home.adopted;
  if (home.name) useMyPlaceStore.setState({ home });
}
/** On the screen for so long, it has been read. */
const READ_MS = 4000;

/** Once after the update that gave everybody a place of their own (./notify-me `adoptPlace`): which one the app has taken for them, and the way to another. */
function Updated({ name, below, onRead, onClose }: { name: string; below: boolean; onRead: () => void; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLElement>(null);
  const read = useRef(onRead);
  useEffect(() => {
    if (!box.current || !("IntersectionObserver" in window)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(
      ([seen]) => {
        clearTimeout(timer);
        if (seen?.isIntersecting) timer = setTimeout(() => read.current(), READ_MS);
      },
      { threshold: 0.9 },
    );
    watch.observe(box.current);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, []);
  return (
    <section ref={box} aria-label={t("Warnings on this device")} data-warn-line className={cn(BOX, below && "mx-4 md:mx-6")}>
      <Bell className="mt-2 size-[1.3125rem] shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <p className={WORDS}>
          <b className="block font-semibold">{t(getsWarnings(), { places: name === NAMELESS ? t("My location") : name })}</b>
          <span className="text-ink-2">{t("Also when you look at another town.")}</span>
        </p>
        <Link href="/alerts" aria-label={t("Change the place you're warned for")} className={buttonClass("secondary", "sm", "pointer-coarse:min-h-11")}>
          {t("Change")}
        </Link>
      </div>
      <IconButton label={t("Close")} onClick={onClose} className="-mr-2 shrink-0 pointer-coarse:size-11">
        <X className="size-4" aria-hidden />
      </IconButton>
    </section>
  );
}

function Offers({ below }: { below: boolean }) {
  const t = useT();
  const ready = useAlertsStore((s) => s.hydrated);
  const { settings, places: saved } = useAlertsStore();
  const mine = useMyPlaceStore();
  const shown = useAppStore((s) => s.location);
  const example = isExample(shown);
  const name = usePlaceName();
  const device = useThisDevice();
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const permission = useSyncExternalStore((cb) => subscribePermission(cb), webPermission, () => "default" as const);
  const [closed, setClosed] = useState<Closed>(readClosed);
  /** What was pressed here, and where: it says how that went until another town is shown. */
  const [done, setDone] = useState<{ at: string; what: "on" | "too" } | null>(null);
  // The iPhone has a card of its own for this, once (./push-hint).
  const [card] = useState(() => device === "can" && isApple() && hintDue("button"));
  useOutlineHere(); // a border town is known once it's there

  const here = spot(shown);
  const said = done?.at === here ? done.what : null;
  const step = device === "add" || device === "ipad";
  const silent = !native && !step && permission !== "granted" && permission !== "default";
  if (!ready || (!said && (example || late === here || silent || nobodyWarns(shown)))) return null;

  const watched = watchedPlaces({ settings, places: placesFor({ shown, example, exampleWatched: false, settings, mine, saved, rules: [] }).places });
  const offer = said ?? (!settings.enabled ? (closed.on || card || device === "update" || device === "safari" ? null : "on") : watched.length && !watched.some((p) => isSameSpot(p, shown)) && !closed.towns?.includes(here) ? "too" : null);
  if (!offer) return null;

  const close = () => {
    const next: Closed = said || offer === "on" ? { ...closed, on: closed.on || offer === "on" } : { ...closed, towns: [...(closed.towns ?? []), here].slice(-KEPT) };
    setDone(null);
    setClosed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* It comes again. */
    }
  };
  return (
    <section aria-label={t("Warnings on this device")} data-warn-line className={cn(BOX, below && "mx-4 md:mx-6")}>
      <Bell className="mt-2 size-[1.3125rem] shrink-0" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        {offer === "on" ? (
          <On name={name} step={step} pressed={said === "on"} push={device === "can" && !outsideUs(shown)} onPress={() => setDone({ at: here, what: "on" })} onRefused={() => setDone(null)} />
        ) : (
          <Too name={name} watched={watched.map((p) => (p.name === NAMELESS ? t("My location") : p.name))} full={saved.length >= MAX_PLACES} added={said === "too"} onAdd={() => {
              // As it is on the screen: one's own town stays what it was.
              if (useAlertsStore.getState().addPlace({ name: shown.name, lat: shown.lat, lon: shown.lon, country: shown.country })) setDone({ at: here, what: "too" });
            }} />
        )}
      </div>
      <IconButton label={t("Close")} onClick={close} className="-mr-2 shrink-0 pointer-coarse:size-11">
        <X className="size-4" aria-hidden />
      </IconButton>
    </section>
  );
}

const BOX = "flex items-start gap-2.5 border-t border-line py-2.5 text-[0.90625rem] leading-[1.1875rem]";
const getsWarnings = () => (phone() ? "This phone gets the warnings for {places}." : computer() ? "This computer gets the warnings for {places}." : "This device gets the warnings for {places}.");
const WORDS = "min-w-0 flex-1 basis-44 break-words";
const thisDevice = () => (phone() ? "Get warnings for {place} on this phone" : computer() ? "Get warnings for {place} on this computer" : "Get warnings for {place} on this device");

function On({ name, step, pressed, push, onPress, onRefused }: { name: string; step: boolean; pressed: boolean; /** Our server can wake this browser for this place, if it offers that. */ push: boolean; onPress: () => void; onRefused: () => void }) {
  const t = useT();
  const { Part: TurnOn } = usePart(loadTurnOn, !step);
  /** Pressed before the button's code was here. */
  const [early, setEarly] = useState(false);
  const title = <b className="block font-semibold">{t(thisDevice(), { place: name })}</b>;
  if (step)
    return (
      <>
        <p className={WORDS}>
          {title}
          <span className="text-ink-2">{t("Put Storm Central on your Home Screen first.")}</span>
        </p>
        <Link href="/alerts" className={buttonClass("secondary", "sm", "pointer-coarse:min-h-11")}>
          {t("Show me how")}
        </Link>
      </>
    );
  if (TurnOn) return <TurnOn name={name} title={title} words={WORDS} push={push} pressed={pressed} early={early} onPress={onPress} onRefused={onRefused} />;
  return (
    <>
      <p className={WORDS}>
        {title}
        <span className="text-ink-2">{"\u00a0"}</span>
      </p>
      <Button size="sm" className="pointer-coarse:min-h-11" disabled={early} onClick={() => setEarly(true)}>
        {t("Turn on")}
      </Button>
    </>
  );
}

function Too({ name, watched, full, added, onAdd }: { name: string; watched: readonly string[]; full: boolean; added: boolean; onAdd: () => void }) {
  const t = useT();
  const names = watched.length > 3 ? t("{n} places", { n: watched.length }) : new Intl.ListFormat(t.locale, { type: "conjunction" }).format(watched);
  return (
    <>
      <p role="status" className={WORDS}>
        {added ? (
          t("You get the warnings for {place} too now.", { place: name })
        ) : (
          <>
            {t(getsWarnings(), { places: names })}
            {full && <span className="block text-ink-2">{t("There's no room for another: {n} places are saved.", { n: MAX_PLACES })}</span>}
          </>
        )}
      </p>
      {added ? null : full ? (
        <Link href="/alerts" className={buttonClass("secondary", "sm", "pointer-coarse:min-h-11")}>
          {t("Saved places")}
        </Link>
      ) : (
        <Button size="sm" className="pointer-coarse:min-h-11" onClick={onAdd}>
          {t("Warn me here too")}
        </Button>
      )}
    </>
  );
}
