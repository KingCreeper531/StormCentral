"use client";

import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, BookmarkCheck, Crosshair, MapPin } from "lucide-react";
import { Fragment, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { preconnect } from "react-dom";
import { PLACE_HOSTS, searchPlaces, type Place } from "@/lib/api/open-meteo";
import { useGeolocate } from "@/hooks/use-geolocate";
import { useT } from "@/lib/i18n/use-t";
import { isSameSpot } from "@/lib/same-spot";
import { cn } from "@/lib/utils";
import { PlaceCredit } from "../ui/place-credit";
import type { SavedPlace } from "@/lib/alerting/types";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";

type Item =
  | { kind: "gps" }
  | { kind: "saved"; place: SavedPlace }
  | { kind: "place"; place: Place };

const placeName = (p: Place) => [p.name, p.countryCode === "US" ? p.region : p.country].filter(Boolean).join(", ");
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
    placeholderData: (before: Place[] | undefined, asked) => (asked && goesOn(asked.queryKey[1] as string, term.toLowerCase()) ? before : undefined),
  });

/** The same words with more typed, or some taken away. */
export const goesOn = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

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

/**
 * What stands under a finger stays there until it's lifted: an answer that comes in between waits. Else the browser finds
 * another row under it than the one that was pressed, and clicks neither.
 */
function useHeld<T>(): [T | null, (shown: T) => void] {
  const [held, setHeld] = useState<T | null>(null);
  useEffect(() => {
    if (held === null) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const free = () => setHeld(null);
    const lifted = () => (timer = setTimeout(free, CLICK_MS));
    window.addEventListener("pointerup", lifted);
    window.addEventListener("pointercancel", free);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", lifted);
      window.removeEventListener("pointercancel", free);
    };
  }, [held]);
  return [held, setHeld];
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

/** What the place search lists: your location and saved places, or what was found; the bookmark on a result saves it (saved places also get warning alerts). */
export function PlaceResults({ term, entered, isTyped, visit, keys, onActive, onClose: close }: PlaceResultsProps) {
  const t = useT();
  const setLocation = useAppStore((s) => s.setLocation);
  const saved = useAlertsStore((s) => s.places);
  const addPlace = useAlertsStore((s) => s.addPlace);
  const removePlace = useAlertsStore((s) => s.removePlace);
  const qc = useQueryClient();
  const { locate, state: gps, error: gpsError, clearError } = useGeolocate();
  const [cursor, setCursor] = useState(0);
  const [held, hold] = useHeld<Item[]>();
  const list = useRef<HTMLUListElement>(null);
  const q = useDebounced(term.trim(), 120);
  const here = useAppStore((s) => s.location);
  const places = useQuery({ ...geocode(q, here), enabled: q.length >= 2 });

  /** Counts up when a GPS fix still on its way isn't wanted any more: a place was typed. */
  const asked = useRef(0);
  const [shownFor, setShownFor] = useState(term);
  if (shownFor !== term) {
    setShownFor(term);
    setCursor(0);
  }
  useEffect(() => {
    asked.current++;
    clearError();
    // Only for new words.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);

  // Empty search: your location and saved places. Typing: matching saved places, then search results.
  const found = useMemo<Item[]>(() => {
    const needle = term.trim().toLowerCase();
    // From the start of a word: "york" finds New York, "ames" is not Jamestown.
    const savedHits = saved.filter((p) => !needle || ` ${p.name.toLowerCase()}`.includes(` ${needle}`)).map<Item>((place) => ({ kind: "saved", place }));
    const results = (places.data ?? []).map<Item>((place) => ({ kind: "place", place }));
    // Only with nothing typed: first in the list, Enter would pick it instead of the place typed.
    return needle ? [...savedHits, ...results] : [{ kind: "gps" }, ...savedHits];
  }, [places.data, term, saved]);
  const items = held ?? found;
  // It never gets smaller while it's open: what is pressed is inside, whatever has just changed.
  useLayoutEffect(() => {
    const el = list.current;
    if (el?.offsetHeight && el.offsetHeight > parseFloat(el.style.getPropertyValue("--tallest") || "0")) el.style.setProperty("--tallest", `${el.offsetHeight}px`);
  });

  const isSaved = (p: Place) => saved.find((s) => isSameSpot(s, asPlace(p)));
  const toggleSave = (p: Place) => {
    const existing = isSaved(p);
    if (existing) removePlace(existing.id);
    else addPlace(asPlace(p));
  };

  const choose = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === "place") {
      const p = item.place;
      setLocation({ ...asPlace(p), source: "search" });
    } else if (item.kind === "saved") {
      const p = item.place;
      setLocation({ lat: p.lat, lon: p.lon, name: p.name, country: p.country, source: "search" });
    } else {
      // Stay open until there is a fix, so what went wrong can be said.
      const request = ++asked.current;
      const during = visit();
      void locate(() => asked.current === request && visit() === during).then((done) => done && close());
      return;
    }
    close();
  };

  /** Enter: the highlighted row. Pressed before the search caught up with the typing, the first match for what was typed. */
  const enter = async () => {
    const typed = term.trim();
    const item = items[cursor];
    if (cursor > 0 || item?.kind === "saved" || typed.length < 2 || (typed === q && !places.isFetching && (item || !places.isError))) return choose(item);
    const first = await qc.fetchQuery(geocode(typed, here)).catch(() => null);
    if (first?.[0] && isTyped(typed)) choose({ kind: "place", place: first[0] });
  };

  useImperativeHandle(keys, () => (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setCursor((c) => Math.min(items.length - 1, c + 1));
    else if (e.key === "ArrowUp") setCursor((c) => Math.max(0, c - 1));
    else if (e.key === "Enter") void enter();
    else return;
    e.preventDefault();
  });
  const active = items[cursor] ? `pal-${cursor}` : undefined;
  useEffect(() => onActive(active), [active, onActive]);
  useEffect(() => {
    if (entered) void enter();
    // Connect now to what the new place's weather comes from, so it doesn't wait for that later.
    for (const host of PLACE_HOSTS) preconnect(host, { crossOrigin: "anonymous" });
    // Once, as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const status = !term.trim()
    ? gps === "locating"
      ? t("Finding your location…")
      : gpsError
        ? t(gpsError)
        : ""
    : places.isFetching
      ? t("Searching…")
      : q.length >= 2 && (places.isError || (places.fetchStatus === "paused" && !places.data))
        ? t("The search didn't work just now. Check your connection and try again.")
        : q.length >= 2 && places.data?.length === 0
          ? t("No places match “{q}”.", { q })
          : "";

  return (
    <>
      {/* Always mounted (zero height when empty) so screen readers announce changes. Under the list, so that it moves no row away from the finger. */}
      <p role="status" aria-live="polite" className={cn("px-4 text-xs text-ink-2", items.length > 0 && "order-1", status && (items.length ? "pt-1 pb-2.5" : "pt-2.5 pb-1"))}>
        {status}
      </p>

      <ul
        ref={list}
        id="palette-list"
        role="listbox"
        aria-label={t("Results")}
        onPointerDown={() => hold(items)}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5 pb-[calc(env(safe-area-inset-bottom)_+_8px)] md:min-h-[min(var(--tallest,0px),440px,60vh)] md:max-h-[min(440px,60vh)] md:flex-none md:pb-1.5"
      >
        {items.map((item, i) => {
          const heading =
            item.kind !== "gps" && (i === 0 || items[i - 1]!.kind !== item.kind) ? (item.kind === "place" ? t("Places") : t("Saved")) : null;
          const selected = i === cursor;
          return (
            <Fragment key={item.kind === "gps" ? "gps" : `${item.kind}-${item.place.id}`}>
              {heading && (
                <li role="presentation" aria-hidden className="label px-2.5 pt-2 pb-1">
                  {heading}
                </li>
              )}
              <li
                id={`pal-${i}`}
                role="option"
                aria-selected={selected}
                onMouseEnter={() => setCursor(i)}
                // The focus stays in the search box, where Esc and the arrow keys are handled.
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(item)}
                className={cn(
                  "flex min-h-10 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] px-2.5 text-sm pointer-coarse:min-h-12",
                  selected ? "bg-surface-2 text-ink" : "text-ink-2",
                )}
              >
                {item.kind === "gps" ? (
                  <>
                    <span className="grid w-7 shrink-0 place-items-center text-ink-2">
                      <Crosshair className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{t("Use my current location")}</span>
                  </>
                ) : item.kind === "saved" ? (
                  <>
                    <span className="grid w-7 shrink-0 place-items-center text-ink-2">
                      <MapPin className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{item.place.name}</span>
                    <BookmarkButton saved label={item.place.name} onToggle={() => removePlace(item.place.id)} />
                  </>
                ) : (
                  <>
                    <span className="grid h-5 min-w-7 shrink-0 place-items-center rounded-[4px] border border-line px-1 font-mono text-[0.6875rem] text-ink-2">
                      {item.place.countryCode}
                    </span>
                    {/* Wraps: with large text on a small phone the state would be cut off, and it is what tells two Springfields apart. */}
                    <span className="min-w-0 flex-1 py-1.5 break-words">
                      <span className="mr-1 font-medium text-ink">{item.place.name}</span>{" "}
                      <span className="text-ink-2">{[item.place.beside && t("near {place}", { place: item.place.beside }), item.place.region, item.place.country].filter(Boolean).join(", ")}</span>
                    </span>
                    <BookmarkButton saved={!!isSaved(item.place)} label={placeName(item.place)} onToggle={() => toggleSave(item.place)} />
                  </>
                )}
              </li>
            </Fragment>
          );
        })}
      </ul>
      {items.some((i) => i.kind === "place") && <PlaceCredit className="order-1 shrink-0 text-[min(0.75rem,15px)] leading-[1.35] border-t border-line px-4 pt-2 pb-[calc(env(safe-area-inset-bottom)_+_8px)] md:pb-2" />}
    </>
  );
}
