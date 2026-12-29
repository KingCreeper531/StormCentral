"use client";

import { Bell, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useOutlineHere } from "@/hooks/use-in48";
import { usePart } from "@/hooks/use-part";
import { useThisDevice } from "@/hooks/use-this-device";
import { subscribePermission, webPermission } from "@/lib/alerting/notify-web";
import { placesFor, type MyPlace } from "@/lib/alerting/my-place";
import { watchedPlaces, watchesNothing } from "@/lib/alerting/watch";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { useUsOnly } from "@/lib/native/us-only";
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
import { FOCUS_MS, toPlace } from "../shell/to-place";
import { Button, buttonClass, IconButton } from "../ui/button";
import Link from "../ui/link";
import { noneCome, warnHere } from "./notify-me";
import { OWN_LINE, OwnWarning } from "./own-warning";
import { useWarned } from "./use-warned";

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

/** "No place is watched" was closed: until the next visit, for whoever has warnings on counts on them. */
let noneClosed = false;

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
 * the settings say then how to allow them. With another town on the screen it also says when one's own has a warning.
 *
 * `below`: in the page rather than in the opening.
 */
export function WarnLine({ below = false }: { below?: boolean }) {
  const home = useMyPlaceStore((s) => s.home);
  const own = useAlertsStore((s) => s.hydrated && s.settings.enabled && s.settings.watchCurrent) ? home : undefined;
  const shown = useAppStore((s) => s.location);
  const [telling, setTelling] = useState(updated);
  const permission = useSyncExternalStore((cb) => subscribePermission(cb), webPermission, () => "default" as const);
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  useOutlineHere(); // a border town is known once it's there
  const usOnly = useUsOnly((s) => s.usOnly);
  const tells = (own?.adopted || telling) && own && spot(shown) !== late && (native || permission === "granted") && !noneCome(own, usOnly ?? native);
  return (
    <>
      {own && !isSameSpot(own, shown) && <OwnWarning key={spot(own)} own={own} className={cn(BOX, below && "mx-4 md:mx-6")} />}
      {tells ? (
        <Updated
          below={below}
          onRead={() => {
            toldOnce();
            setTelling(true);
          }}
          onClose={() => {
            toldOnce();
            updated = false;
            setTelling(false);
            setTimeout(toPlace, FOCUS_MS);
          }}
        />
      ) : (
        <Offers below={below} />
      )}
    </>
  );
}

/** A place that is none: drawn anew, with nothing done anywhere. */
const NOWHERE = { at: "", what: "none" } as const;
/** It has been said in this visit, and stands until it's closed or the visit ends. */
let updated = false;
/** Nobody hears it a second time. */
function toldOnce() {
  updated = true;
  const home = { ...useMyPlaceStore.getState().home } as MyPlace;
  delete home.adopted;
  if (home.name) useMyPlaceStore.setState({ home });
}
/** Its first words on the screen for so long, it has been read. */
const READ_MS = 4000;

/** Once after the update that gave everybody a place of their own (./notify-me `adoptPlace`): which one the app has taken for them, and the way to another. */
function Updated({ below, onRead, onClose }: { below: boolean; onRead: () => void; onClose: () => void }) {
  const t = useT();
  const { text } = useWarned();
  // Not all of it: held sideways, with large letters, it's taller than the screen.
  const first = useRef<HTMLSpanElement>(null);
  const read = useRef(onRead);
  useEffect(() => {
    if (!first.current || !("IntersectionObserver" in window)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = new IntersectionObserver(
      ([seen]) => {
        clearTimeout(timer);
        if (seen?.isIntersecting) timer = setTimeout(() => read.current(), READ_MS);
      },
      { threshold: 0.9 },
    );
    watch.observe(first.current);
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
  }, []);
  return (
    <section aria-label={t("Warnings on this device")} data-warn-line className={cn(BOX, below && "mx-4 md:mx-6")}>
      <Bell className={SIGN} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        <p className={cn(WORDS, "font-semibold")}>
          <span ref={first} aria-hidden className="inline-block size-px" />
          {text}
        </p>
        <Link href="/alerts#my-place" aria-label={t("Change the place you're warned for")} className={buttonClass("secondary", "sm", PRESS)}>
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
  const { settings, places: saved, rules } = useAlertsStore();
  const mine = useMyPlaceStore();
  const shown = useAppStore((s) => s.location);
  const example = isExample(shown);
  const name = usePlaceName();
  const device = useThisDevice();
  const native = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  const usOnly = useUsOnly((s) => s.usOnly);
  const permission = useSyncExternalStore((cb) => subscribePermission(cb), webPermission, () => "default" as const);
  const [closed, setClosed] = useState<Closed>(readClosed);
  /** What was pressed here, and where: it says how that went until another town is shown. */
  const [done, setDone] = useState<{ at: string; what: "on" | "too" | "none"; /** The place they were warned for until then. */ was?: string } | null>(null);
  // The iPhone has a card of its own for this, once (./push-hint).
  const [card] = useState(() => device === "can" && isApple() && hintDue("button"));

  const here = spot(shown);
  const said = done?.at === here ? done.what : null;
  const step = device === "add" || device === "ipad";
  const silent = !native && !step && permission !== "granted" && permission !== "default";
  if (!ready || (!said && (example || late === here || silent || noneCome(shown, usOnly ?? native)))) return null;

  const watched = watchedPlaces({ settings, places: placesFor({ shown, example, exampleWatched: false, settings, mine, saved, rules: [] }).places });
  const nothing = watchesNothing({ settings, watched, rules }) && (native || permission === "granted");
  const offer = said ?? (nothing ? (noneClosed ? null : "none") : !settings.enabled ? (closed.on || card || device === "update" || device === "safari" ? null : "on") : watched.length && !watched.some((p) => isSameSpot(p, shown)) && !closed.towns?.includes(here) ? "too" : null);
  if (!offer) return null;

  const close = () => {
    setTimeout(toPlace, FOCUS_MS);
    if (offer === "none") {
      noneClosed = !said;
      return setDone(said ? null : { ...NOWHERE });
    }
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
      <Bell className={SIGN} aria-hidden />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-2">
        {offer === "on" ? (
          <On name={name} step={step} pressed={said === "on"} push={device === "can" && !outsideUs(shown)} was={done?.was} onPress={() => setDone({ at: here, what: "on", was: mine.home && !isSameSpot(mine.home, shown) ? mine.home.name : undefined })} onRefused={() => setDone(null)} />
        ) : offer === "none" ? (
          <>
            <p role="status" className={WORDS}>
              {said ? (
                <b className="block font-semibold">{t("Warnings are on for {place}.", { place: name })}</b>
              ) : (
                <>
                  <b className="block font-semibold">{t("Notifications are on, but not for any place.")}</b>
                  <span className="text-ink-2">{t("So no warnings are sent.")}</span>
                </>
              )}
            </p>
            {!said && (
              <Button
                size="sm"
                className={PRESS}
                onClick={() => {
                  warnHere();
                  setDone({ at: here, what: "none" });
                }}
              >
                {t("Get warnings for {place}", { place: name })}
              </Button>
            )}
          </>
        ) : (
          <Too name={name} full={saved.length >= MAX_PLACES} added={said === "too"} onAdd={() => {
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

/** Large letters on a small phone need the sign's room for the words. */
const SIGN = "mt-2 size-[1.3125rem] shrink-0 @max-[14rem]:hidden";
const BOX = `${OWN_LINE} flex items-start gap-2.5 border-t`;
/** A long word or large letters take a second line rather than run off the screen. */
const PRESS = "h-auto min-h-8 max-w-full py-1 text-left whitespace-normal pointer-coarse:min-h-11";
const WORDS = "min-w-0 flex-1 basis-[min(11rem,100%)] break-words";
const thisDevice = () => (phone() ? "Get warnings for {place} on this phone" : computer() ? "Get warnings for {place} on this computer" : "Get warnings for {place} on this device");

function On({ name, step, pressed, was, push, onPress, onRefused }: { name: string; step: boolean; pressed: boolean; was?: string; /** Our server can wake this browser for this place, if it offers that. */ push: boolean; onPress: () => void; onRefused: () => void }) {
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
        <Link href="/alerts#closed-warnings" className={buttonClass("secondary", "sm", PRESS)}>
          {t("Show me how")}
        </Link>
      </>
    );
  if (TurnOn) return <TurnOn name={name} title={title} words={WORDS} press={PRESS} browser={computer()} push={push} pressed={pressed} was={was} early={early} onPress={onPress} onRefused={onRefused} />;
  return (
    <>
      <p className={WORDS}>
        {title}
        <span className="text-ink-2">{"\u00a0"}</span>
      </p>
      <Button size="sm" className={PRESS} disabled={early} onClick={() => setEarly(true)}>
        {t("Turn on")}
      </Button>
    </>
  );
}

function Too({ name, full, added, onAdd }: { name: string; full: boolean; added: boolean; onAdd: () => void }) {
  const t = useT();
  const { text } = useWarned();
  return (
    <>
      <p role="status" className={WORDS}>
        {added ? (
          t("You get the warnings for {place} too now.", { place: name })
        ) : (
          <>
            {text}
            {full && <span className="block text-ink-2">{t("There's no room for another: {n} places are saved.", { n: MAX_PLACES })}</span>}
          </>
        )}
      </p>
      {added ? null : full ? (
        <Link href="/alerts#saved-places" className={buttonClass("secondary", "sm", PRESS)}>
          {t("Saved places")}
        </Link>
      ) : (
        <Button size="sm" className={PRESS} onClick={onAdd}>
          {t("Warn me here too")}
        </Button>
      )}
    </>
  );
}
