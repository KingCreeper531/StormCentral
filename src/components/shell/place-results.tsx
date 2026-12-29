"use client";

import { onlineManager, queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, Crosshair, History, MapPin, X } from "lucide-react";
import { Fragment, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { preconnect } from "react-dom";
import type { Place } from "@/lib/api/open-meteo";
import { PLACE_HOSTS, searchPlaces } from "@/lib/api/open-meteo-more";
import { useGeolocate } from "@/hooks/use-geolocate";
import type { Translator } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/use-t";
import { forgetPlaces, type RecentPlace, recentPlaces, rememberPlaces, SHOWN } from "@/lib/recent-places";
import { isSameSpot } from "@/lib/same-spot";
import { US_STATES } from "@/lib/us-states";
import { cn } from "@/lib/utils";
import { PlaceCredit } from "../ui/place-credit";
import type { SavedPlace } from "@/lib/alerting/types";
import { MAX_PLACES, useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";

type Item =
  | { kind: "gps" }
  | { kind: "saved"; place: SavedPlace }
  | { kind: "recent"; place: RecentPlace & { id: string } }
  | { kind: "place"; place: Place };

/** "Boston, MA", as the phone's own position has it: the whole word made two lines of it on a phone. */
const stateOf = (name: string) => Object.entries(US_STATES).find(([, whole]) => whole === name)?.[0] ?? name;
const placeName = (p: Place) => [p.name, p.countryCode === "US" ? stateOf(p.region) : p.country].filter(Boolean).join(", ");
/** A result as it is selected and saved. */
const asPlace = (p: Place) => ({ lat: p.lat, lon: p.lon, name: placeName(p), ...(p.countryCode && { country: p.countryCode }) });

/** `near`: the place shown, so that of two towns of a name the one next door comes first. */
const geocode = (term: string, near: { lat: number; lon: number }) =>
  queryOptions({
    queryKey: ["geocode", term.toLowerCase(), Math.round(near.lat), Math.round(near.lon)],
    queryFn: ({ signal }) => searchPlaces(term, signal, near),
    staleTime: 24 * 3_600_000,
    // What was found so far stays while the next letter is looked up. With nothing there for that moment, a press on a
    // place that was just seen fell on what's behind the search, and only closed it.
    placeholderData: (before: Place[] | undefined, asked) => (term.length > 1 && asked && goesOn(asked.queryKey[1] as string, term.toLowerCase()) ? before : undefined),
  });

/** The same words with more typed, or some taken away. */
export const goesOn = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

/** Not a town by that name, nor one in Spanish. */
const HERE = /^(?:near me|nearby|(?:my|current|my current) location|here|where am i|cerca de m[ií]|mi ubicaci[oó]n(?: actual)?|ubicaci[oó]n actual|aqu[ií])$/i;
/** "I-80", "US 1", "Route 66": hundreds of miles, with as many kinds of weather. */
const ROAD = /^(?:(?:i|us|sr|rt|rte|route|hwy|highway|interstate|state route|us (?:route|highway)|carretera|autopista)[ -]?\d{1,3}[a-z]?|.+ (?:turnpike|expressway|freeway|interstate|parkway|thruway))$/i;

const HEADINGS = { saved: "Saved", recent: "Recent", place: "Places" } as const;

/** Save or unsave a place without choosing it (the row itself picks it). */
function BookmarkButton({ saved, label, onToggle }: { saved: boolean; label: string; onToggle: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      aria-label={saved ? t("Remove {place} from saved places", { place: label }) : t("Save {place}", { place: label })}
      aria-pressed={saved}
      title={saved ? t("Saved") : t("Save place")}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-3 hover:text-ink pointer-coarse:size-11"
    >
      {saved ? <BookmarkCheck className="size-4 text-accent" aria-hidden /> : <Bookmark className="size-4" aria-hidden />}
    </button>
  );
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** The click comes with the finger lifting, or right after it. */
const CLICK_MS = 100;
/** Until somebody has seen that a row changed, and stopped a finger that was on its way. */
const SEEN_MS = 700;
/** A tap that came too soon makes that this much longer, for the second one of a double tap. Once: more would look like a hang. */
const AGAIN_MS = 350;

const keyOf = (item: Item) => (item.kind === "gps" ? "gps" : `${item.kind}-${item.place.id}`);

/**
 * What is under a finger doesn't change. The rows stay from the press until the finger is lifted: else the browser finds
 * another one there than the one that was pressed, and clicks neither. And a press on a row that held another place a
 * moment before was meant for that one: `press` says so, and it only marks the row.
 */
function useSteady(found: Item[], term: string) {
  const [held, setHeld] = useState<{ rows: Item[]; term: string } | null>(null);
  // Other words end it too, should the finger's lifting never be heard of.
  if (held && held.term !== term) setHeld(null);
  useEffect(() => {
    if (!held) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const free = () => setHeld(null);
    const lifted = () => (timer = setTimeout(free, CLICK_MS));
    window.addEventListener("pointerup", lifted);
    window.addEventListener("pointercancel", free);
    window.addEventListener("contextmenu", free);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", lifted);
      window.removeEventListener("pointercancel", free);
      window.removeEventListener("contextmenu", free);
    };
  }, [held]);
  const rows = held?.term === term ? held.rows : found;

  /** What each row holds, when it held another place last, and until when a press may have been meant for that. */
  const was = useRef<{ key: string; since: number; until: number }[]>([]);
  useLayoutEffect(() => {
    const now = performance.now();
    was.current = rows.map((item, i) => {
      const [key, before] = [keyOf(item), was.current[i]];
      return before?.key === key ? before : { key, since: now, until: before ? now + SEEN_MS : -Infinity };
    });
  }, [rows]);
  const press = (i: number, holds: boolean): boolean => {
    const row = was.current[i];
    const now = performance.now();
    const mistaken = !!row && now < row.until;
    if (mistaken) row.until = Math.max(row.until, Math.min(now, row.since + SEEN_MS) + AGAIN_MS);
    if (holds) setHeld({ rows, term });
    return mistaken;
  };
  return { rows, press };
}

export interface PlaceResultsProps {
  /** What's typed (./command-palette has the box, so it's there before this). */
  term: string;
  /** Enter was pressed before this was here. */
  entered: boolean;
  /** The search is still about these words. */
  isTyped: (typed: string) => boolean;
  /** Which opening of the search this is. */
  visit: () => number;
  /** The arrow keys and Enter, from the box. */
  keys: React.Ref<(e: React.KeyboardEvent) => void>;
  /** The id of the row the arrow keys are on, for screen readers. */
  onActive: (id: string | undefined) => void;
  onClose: () => void;
}

/** What tells two places of one name apart. */
const details = (p: Place, t: Translator) => [p.beside && t("near {place}", { place: p.beside }), p.region, p.country].filter(Boolean);

/** What the place search lists: your location, saved places and the last ones chosen, or what was found; the bookmark on a result saves it (saved places also get warning alerts). */
export function PlaceResults({ term, entered, isTyped, visit, keys, onActive, onClose: close }: PlaceResultsProps) {
  const t = useT();
  const setLocation = useAppStore((s) => s.setLocation);
  const saved = useAlertsStore((s) => s.places);
  const addPlace = useAlertsStore((s) => s.addPlace);
  const removePlace = useAlertsStore((s) => s.removePlace);
  const qc = useQueryClient();
  const { locate, state: gps, error: gpsError, clearError } = useGeolocate();
  /** The row that the arrow keys or the mouse went to. */
  const [picked, setPicked] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);
  /** The press now under way: on which row, and whether it was meant for what the row held before. */
  const pressed = useRef<{ key: string | undefined; mistaken: boolean } | null>(null);
  /** There was no room for one more saved place. */
  const [full, setFull] = useState(false);
  const q = useDebounced(term.trim(), 120);
  const here = useAppStore((s) => s.location);
  const refused = useAppStore((s) => s.paletteOpen === "denied");
  /** As they were when it opened, without those taken out since. */
  const [recent, setRecent] = useState(recentPlaces);
  /** What was taken out, for screen readers. */
  const [gone, setGone] = useState("");
  const places = useQuery({ ...geocode(q, here), enabled: q.length >= 2 });

  /** Counts up when a GPS fix still on its way isn't wanted any more: a place was typed. */
  const asked = useRef(0);
  const [shownFor, setShownFor] = useState(term);
  if (shownFor !== term) {
    setShownFor(term);
    setPicked(null);
    setFull(false);
    setGone("");
  }
  useEffect(() => {
    asked.current++;
    clearError();
    // In a low window it's the box around it that scrolls.
    for (const el of [list.current, list.current?.parentElement]) if (el) el.scrollTop = 0;
    // Only for new words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  // Empty search: your location, saved places and the last ones chosen. Typing: matching saved places, then search results.
  const found = useMemo<Item[]>(() => {
    const needle = term.trim().toLowerCase();
    // From the start of a word: "york" finds New York, "ames" is not Jamestown.
    const savedHits = saved.filter((p) => !needle || ` ${p.name.toLowerCase()}`.includes(` ${needle}`)).map<Item>((place) => ({ kind: "saved", place }));
    const results = (places.data ?? []).map<Item>((place) => ({ kind: "place", place }));
    const again = recent
      .filter((p) => !isSameSpot(p, here) && !saved.some((s) => isSameSpot(s, p)))
      .slice(0, SHOWN)
      .map<Item>((place) => ({ kind: "recent", place: { ...place, id: `${place.lat},${place.lon}` } }));
    if (!needle) return [{ kind: "gps" }, ...savedHits, ...again];
    // Only with nothing typed: first in the list, Enter would pick it instead of the place typed.
    return !HERE.test(needle) ? [...savedHits, ...results] : [{ kind: "gps" }, ...savedHits, ...results];
  }, [places.data, term, saved, recent, here]);
  const { rows: items, press } = useSteady(found, term);
  /** They answer what is typed. Else they're from the letters before: dimmed, never marked, and only a press takes one. */
  const answered = term.trim() === q && !places.isPlaceholderData;
  const canMark = (item: Item) => answered || item.kind !== "place";
  /** The row an event is on. */
  const rowOf = (e: React.SyntheticEvent<HTMLElement>) => [...e.currentTarget.querySelectorAll("[role=option]")].findIndex((el) => el.contains(e.target as Node));
  /** The row was chosen with the arrow keys. */
  const byKey = useRef(false);
  const mark = (item: Item | undefined) => item && canMark(item) && setPicked(keyOf(item));
  const at = items.findIndex((item) => keyOf(item) === picked && canMark(item));
  const cursor = at >= 0 ? at : items[0] && canMark(items[0]) ? 0 : -1;
  // It never gets smaller while it's open: what is pressed is inside, whatever has just changed.
  useLayoutEffect(() => {
    const el = list.current;
    if (el?.offsetHeight && el.offsetHeight > parseFloat(el.style.getPropertyValue("--tallest") || "0")) el.style.setProperty("--tallest", `${el.offsetHeight}px`);
  });

  const isSaved = (p: RecentPlace) => saved.find((s) => isSameSpot(s, p));
  const toggleSave = ({ lat, lon, name, country }: RecentPlace) => {
    const place = { lat, lon, name, ...(country && { country }) };
    const existing = isSaved(place);
    if (existing) removePlace(existing.id);
    setFull(!existing && !addPlace(place));
  };

  const choose = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind !== "gps") {
      const p = item.kind === "place" ? asPlace(item.place) : item.place;
      const place = { lat: p.lat, lon: p.lon, name: p.name, country: p.country };
      rememberPlaces(here, place);
      setLocation({ ...place, source: "search" });
    } else {
      // Stay open until there is a fix, so what went wrong can be said.
      const request = ++asked.current;
      const during = visit();
      void locate(() => asked.current === request && visit() === during).then((done) => {
        if (!done) return;
        rememberPlaces(here);
        close();
      });
      return;
    }
    close();
  };

  /** Counts up with everything that is done here: an Enter still waiting for its answer isn't wanted any more then. */
  const done = useRef(0);
  const forget = (place?: RecentPlace) => {
    done.current++;
    setRecent(forgetPlaces(place));
    setGone(place ? t("{name} was removed", { name: place.name }) : t("The recent places were removed"));
    // Its button goes with it: the keyboard goes on in the search box.
    document.querySelector<HTMLElement>("[aria-controls=palette-list]")?.focus();
  };
  const offline = places.fetchStatus === "paused";
  useEffect(() => void done.current++, [offline]);
  /** Enter: the marked row, or the first match for what is typed. */
  const enter = async () => {
    const typed = term.trim();
    const mine = ++done.current;
    if (items[cursor]) return choose(items[cursor]);
    if (typed.length < 2 || !onlineManager.isOnline() || (answered && !places.isFetching && !places.isError)) return;
    const first = (await qc.fetchQuery(geocode(typed, here)).catch(() => null))?.[0];
    if (first && done.current === mine && isTyped(typed)) choose({ kind: "place", place: first });
  };
  const move = (by: 1 | -1) => {
    done.current++;
    const item = items[Math.min(items.length - 1, Math.max(0, cursor + by))];
    mark(item);
  };

  useImperativeHandle(keys, () => (e: React.KeyboardEvent) => {
    byKey.current = e.key.startsWith("Arrow");
    if (e.key === "ArrowDown") move(1);
    else if (e.key === "ArrowUp") move(-1);
    else if (e.key === "Enter") void enter();
    // In an empty box there's nothing else to delete.
    else if (e.key === "Delete" && !term && items[cursor]?.kind === "recent") forget(items[cursor].place);
    else return;
    e.preventDefault();
  });
  const active = items[cursor] ? `pal-${keyOf(items[cursor])}` : undefined;
  useEffect(() => onActive(active), [active, onActive]);
  // The arrow keys may go to a row that's out of sight. The mouse only marks what it's on.
  useEffect(() => {
    if (byKey.current && active) list.current?.querySelector("[aria-selected=true]")?.scrollIntoView({ block: "nearest" });
    byKey.current = false;
  }, [active]);
  useEffect(() => {
    if (entered) void enter();
    // Connect now to what the new place's weather comes from, so it doesn't wait for that later.
    for (const host of PLACE_HOSTS) preconnect(host, { crossOrigin: "anonymous" });
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const noRoom = full ? t("Up to {n} places", { n: MAX_PLACES }) : "";
  const status = !term.trim() || HERE.test(term.trim())
    ? gps === "locating"
      ? t("Finding your location…")
      : gpsError
        ? t(gpsError)
        : noRoom
    : noRoom
      ? noRoom
      : places.isFetching
        ? t("Searching…")
        : q.length >= 2 && (places.isError || (offline && (!places.data || places.isPlaceholderData)))
          ? t("The search didn't work just now. Check your connection and try again.")
          : answered && ROAD.test(q)
            ? t("A road runs through many places. Type a town on it.")
            : q.length >= 2 && !places.isPlaceholderData && places.data?.length === 0
              ? t("No places match “{q}”.", { q })
              : "";

  return (
    <>
      {/* Why the search opened by itself, above the field: this part comes later, and "order" puts it there. A screen reader has just heard it from the question. */}
      {refused && <p className="order-first px-4 pt-3 text-sm text-ink">{t("Location is off. Type your town or ZIP.")}</p>}
      {/* Always mounted so screen readers announce changes. With something typed its line is kept free, so that it moves no row away from the finger. */}
      <p role="status" aria-live="polite" className={cn("shrink-0 px-4 text-xs text-ink-2", (status || term.trim()) && "min-h-[1.875rem] pt-2.5 pb-1")}>
        {status}
        {!status && gone && <span className="sr-only">{gone}</span>}
        {!status && answered && term.trim() && places.data?.length ? <span className="sr-only">{t(places.data.length === 1 ? "{n} place found" : "{n} places found", { n: places.data.length })}</span> : null}
      </p>

      <ul
        ref={list}
        id="palette-list"
        role="listbox"
        aria-label={t("Results")}
        onPointerDown={(e) => {
          const row = rowOf(e);
          done.current++;
          pressed.current = { key: items[row] && keyOf(items[row]), mistaken: press(row, e.button === 0) };
          // So that it's seen: the next tap, or Enter, takes this one.
          if (pressed.current.mistaken) mark(items[row]);
        }}
        onClickCapture={(e) => {
          const [was, item] = [pressed.current, items[rowOf(e)]];
          pressed.current = null;
          // A click without a press is a screen reader's. A late one may find another row there than was pressed.
          if (!was || !e.detail || (!was.mistaken && was.key === (item && keyOf(item)))) return;
          e.stopPropagation();
          mark(item);
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 pb-[calc(env(safe-area-inset-bottom)_+_8px)] md:min-h-[min(var(--tallest,0px),440px,60vh)] md:max-h-[min(440px,60vh)] md:flex-none md:pb-1.5"
      >
        {items.map((item, i) => {
          const heading =
            item.kind !== "gps" && (i === 0 || items[i - 1]!.kind !== item.kind) ? t(HEADINGS[item.kind]) : null;
          const selected = i === cursor;
          return (
            <Fragment key={keyOf(item)}>
              {heading && (
                <li role="presentation" aria-hidden={item.kind !== "recent" || undefined} className="flex items-end justify-between gap-3 px-2.5 pt-2 pb-1">
                  <span aria-hidden className="label">
                    {heading}
                  </span>
                  {item.kind === "recent" && (
                    <button type="button" aria-label={t("Clear all recent places")} onMouseDown={(e) => e.preventDefault()} onClick={() => forget()} className="relative text-xs font-medium text-accent before:absolute before:-inset-x-2.5 before:-inset-y-1.5 before:content-[''] pointer-coarse:before:-inset-y-3">
                      {t("Clear all")}
                    </button>
                  )}
                </li>
              )}
              <li
                id={`pal-${keyOf(item)}`}
                role="option"
                aria-selected={selected}
                aria-keyshortcuts={item.kind === "recent" ? "Delete" : undefined}
                // Without it the name of a row takes in its bookmark: "Moore Oklahoma Save Moore".
                aria-label={item.kind === "gps" ? undefined : item.kind !== "place" ? `${item.place.name}, ${t(HEADINGS[item.kind])}` : [item.place.name, ...details(item.place, t)].join(", ")}
                // Only when it's the mouse that moves, not the rows under it.
                onMouseMove={(e) => (e.movementX || e.movementY) && mark(item)}
                // The focus stays in the search box, where Esc and the arrow keys are handled.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center gap-3 max-[17rem]:flex-wrap max-[17rem]:justify-end rounded-[var(--radius-control)] px-2.5 text-sm pointer-coarse:min-h-12",
                  selected ? "bg-surface-2 text-ink" : "text-ink-2",
                  // On a fast line nothing flickers.
                  !canMark(item) && "opacity-55 transition-opacity delay-200",
                )}
              >
                {item.kind === "gps" ? (
                  <>
                    <span className="grid w-7 shrink-0 place-items-center text-ink-2">
                      <Crosshair className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{t("Use my current location")}</span>
                  </>
                ) : item.kind !== "place" ? (
                  <>
                    <span className="grid w-7 shrink-0 place-items-center text-ink-2 max-[17rem]:hidden">
                      {item.kind === "saved" ? <MapPin className="size-4" aria-hidden /> : <History className="size-4" aria-hidden />}
                    </span>
                    {/* With very large text on a small phone it has a line of its own, over its buttons. */}
                    <span className="min-w-0 flex-1 py-1.5 font-medium break-words text-ink max-[17rem]:basis-full max-[17rem]:pb-0">{item.place.name}</span>
                    {item.kind === "recent" && (
                      <button
                        type="button"
                        aria-label={t("Remove {name} from recent places", { name: item.place.name })}
                        title={t("Remove")}
                        onClick={(e) => {
                          e.stopPropagation();
                          forget(item.place);
                        }}
                        className="-mr-3 grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] text-ink-2 hover:bg-surface-3 hover:text-ink pointer-coarse:size-11"
                      >
                        <X className="size-4" aria-hidden />
                      </button>
                    )}
                    <BookmarkButton saved={item.kind === "saved"} label={item.place.name} onToggle={() => (item.kind === "saved" ? removePlace(item.place.id) : toggleSave(item.place))} />
                  </>
                ) : (
                  <>
                    <span className="grid h-5 min-w-7 shrink-0 place-items-center rounded-[4px] border border-line px-1 font-mono text-[0.6875rem] text-ink-2">
                      {item.place.countryCode}
                    </span>
                    {/* Wraps: with large text on a small phone the state would be cut off, and it is what tells two Springfields apart. */}
                    <span className="min-w-0 flex-1 py-1.5 break-words">
                      <span className="mr-1 font-medium text-ink">{item.place.name}</span>{" "}
                      <span className="text-ink-2">{details(item.place, t).join(", ")}</span>
                    </span>
                    <BookmarkButton saved={!!isSaved(asPlace(item.place))} label={placeName(item.place)} onToggle={() => toggleSave(asPlace(item.place))} />
                  </>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
      {items.some((i) => i.kind === "place") && <PlaceCredit className="shrink-0 text-[min(0.75rem,15px)] leading-[1.35] border-t border-line px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)_+_8px)] md:pb-2" />}
    </>
  );
}
