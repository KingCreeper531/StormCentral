"use client";

import { searchState } from "@/lib/search-state";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Link2, MapPin, Printer, Radar, Search } from "lucide-react";
import Link from "@/components/ui/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useStormHistory } from "@/hooks/later-queries";
import { useFocusAfter } from "@/hooks/use-focus-after";
import { useNow } from "@/hooks/use-now";
import { getJson } from "@/lib/api/http";
import { searchPlaces } from "@/lib/api/open-meteo-more";
import { looksLikeAddress, titleCase, type AddressResponse } from "@/lib/feeds/address";
import { FIRST_DATE, NEAR_KM, REPORT_RADIUS_MI, hailSizeName, radarImageUrl, timelineSlots, type StormHistory } from "@/lib/feeds/storm-history-parse";
import { placeName } from "@/lib/feeds/report-words";
import { reportCounty, reportRegion, sourceLabel } from "@/lib/feeds/report-words-more";
import { withClock } from "@/lib/clock";
import { eventName } from "@/lib/i18n/nws-events";
import { localeFor, type Lang } from "@/lib/i18n/lang";
import { useLang, useT } from "@/lib/i18n/use-t";
import { getSite } from "@/lib/radar/site-utils";
import { isSameFix, NAMELESS } from "@/lib/place-name";
import { isSameSpot } from "@/lib/same-spot";
import { cn } from "@/lib/utils";
import { formatters, MPH_TO_MS } from "@/lib/weather/units";
import { useAppStore, type AppLocation } from "@/store/app-store";
import { useShowsPlace } from "../shell/page-place";
import { PlaceCredit } from "../ui/place-credit";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { Figure, Section, Sections } from "../ui/section";
import { Told } from "../ui/told";
import { PastTornadoes } from "./past-tornadoes";
import { PastWarnings } from "./past-warnings";
import { WhatCameOpener } from "./what-came";

const INPUT = "h-9 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink outline-none focus:border-accent pointer-coarse:h-11";

interface Query {
  lat: number;
  lon: number;
  name: string;
  date: string;
}

/** The report's query from the URL (?lat=&lon=&name=&date=), so a report can be shared, bookmarked and reloaded. */
function readQuery(sp: URLSearchParams): Query | null {
  const lat = Number(sp.get("lat"));
  const lon = Number(sp.get("lon"));
  const date = sp.get("date") ?? "";
  if (!sp.get("lat") || !sp.get("lon") || !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  return {
    lat,
    lon,
    date,
    name: sp.get("name")?.replace(/^My location$/, "").slice(0, 120) || `${lat.toFixed(3)}, ${lon.toFixed(3)}`,
  };
}

const noSubscribe = () => () => {};

/** Today in the device's zone, as a date input holds it. */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}


/** Address or place → a report query; date picker; the report below. */
export function StormHistoryReport() {
  const t = useT();
  const sp = useSearchParams();
  const query = useMemo(() => readQuery(new URLSearchParams(sp.toString())), [sp]);
  const history = useStormHistory(query);
  const router = useRouter();
  const pathname = usePathname();
  const location = useAppStore((s) => s.location);
  const [place, setPlace] = useState<Choice>(() => (query ? choiceOf(query) : hereOf(location)));
  const [date, setDate] = useState(query?.date ?? "");
  // Back and forward go from report to report: the form says what the page shows.
  const [last, setLast] = useState(query);
  if (query !== last) {
    setLast(query);
    if (query) {
      setPlace(choiceOf(query));
      setDate(query.date);
    }
  }
  useShowsPlace(isSameSpot(place, location) ? null : place.label);
  // Another place's report doesn't stay under the new one's name. "Back" leads to it.
  const choose = (next: Choice) => {
    setPlace(next);
    if (query && !isSameSpot(next, query)) router.push(pathname, { scroll: false });
  };
  // The search at the top selects a place for the whole app: then this page is about that one too. Not while the saved
  // settings come in, and moving along with My location doesn't take away what somebody looks up; nor does the town's name
  // that a place gets later (shell/names-later).
  const follow = useEffectEvent((next: AppLocation, was: AppLocation, chosen: boolean) => {
    if (chosen && next.source !== "gps" && !(was.name === NAMELESS && isSameFix(was, next))) choose(hereOf(next));
    else if (place.key === "here") setPlace(hereOf(next));
  });
  useEffect(() => useAppStore.subscribe((s, was) => s.location !== was.location && follow(s.location, was.location, was.hydrated)), []);
  const address = (day: string) => `${pathname}?${new URLSearchParams({ lat: place.lat.toFixed(4), lon: place.lon.toFixed(4), name: place.label, date: day })}`;
  // The list moves below the report it opened, and the pressed day with it: the keyboard goes on at the report, unless it's somewhere else by then.
  const box = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const ready = !!query && !history.isPending;
  useEffect(() => {
    if (!ready || !asked.current) return;
    asked.current = false;
    const at = document.activeElement;
    if (!at || at === document.body) box.current?.querySelector<HTMLElement>("[data-report]")?.focus({ preventScroll: true });
  }, [ready, query]);
  // Not for the moment either until the address has changed.
  const shown = query && isSameSpot(place, query) ? query : null;
  const told = !query ? null : history.isPending ? t("Loading…") : history.isError ? t("Couldn't load {what}.", { what: t("the storm history") }) : t("The report for {name} is ready.", { name: query.name });
  const openDay = (day: string) => {
    asked.current = true;
    router.push(address(day));
  };
  // From the list a new page, so that "back" leads to the list again; and up to where the report begins.
  const past = (
    <>
      <PastWarnings place={place} picked={query?.date} onPick={openDay} />
      <PastTornadoes key={`${place.lat},${place.lon}`} place={place} />
    </>
  );

  return (
    <div ref={box}>
      <Told>{told}</Told>
      <QueryForm place={place} setPlace={choose} date={date} setDate={setDate} onSubmit={() => router.replace(address(date), { scroll: false })} />
      {!shown ? (
        <Sections className="print:hidden">{past}</Sections>
      ) : history.isPending ? (
        <div className="space-y-3" aria-busy="true">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      ) : history.isError ? (
        <div data-report tabIndex={-1} className="outline-none">
          <ErrorNote error={history.error} what="the storm history" />
        </div>
      ) : (
        <Report query={shown} h={history.data} />
      )}
      {shown && <Sections className="print:hidden">{past}</Sections>}
    </div>
  );
}

// ─── The form ───────────────────────────────────────────────────────────────

interface Choice {
  key: string;
  label: string;
  lat: number;
  lon: number;
  country?: string;
}

const hereOf = (l: AppLocation): Choice => ({ key: "here", label: l.name, lat: l.lat, lon: l.lon, country: l.country });
const choiceOf = (q: Query): Choice => ({ key: "q", label: q.name, lat: q.lat, lon: q.lon });

function QueryForm({ place, setPlace, date, setDate, onSubmit }: { place: Choice; setPlace: (p: Choice) => void; date: string; setDate: (d: string) => void; onSubmit: () => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const focusOn = useFocusAfter(box);
  /** Back to the button with the place, which says which one it is now. */
  const close = (detail: number) => {
    setText("");
    setEditing(false);
    focusOn({ detail }, "#history-place");
  };
  // The page is built ahead of time: today is only known in the browser.
  const max = useSyncExternalStore(noSubscribe, today, () => undefined);

  useEffect(() => {
    const timer = setTimeout(() => setTerm(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);

  const near = useAppStore((s) => `${Math.round(s.location.lat)},${Math.round(s.location.lon)}`);
  const places = useQuery({
    // The order goes by the place on the screen.
    queryKey: ["place-search", term, near],
    queryFn: ({ signal }) => searchPlaces(term, signal, useAppStore.getState().location),
    enabled: term.length >= 2,
    staleTime: 60_000,
  });
  const addressQuery = looksLikeAddress(term);
  const addresses = useQuery({
    queryKey: ["address", term.toLowerCase()],
    queryFn: ({ signal }) =>
      getJson<AddressResponse>(`/api/address?q=${encodeURIComponent(term)}`, {
        signal,
        timeoutMs: 20_000,
      }),
    enabled: addressQuery && term.length >= 5,
    staleTime: 10 * 60_000,
  });

  const choices: Choice[] = [
    ...(addresses.data?.matches ?? []).map((m, i) => ({
      key: `a${i}`,
      label: titleCase(m.address),
      lat: m.lat,
      lon: m.lon,
    })),
    ...(places.data ?? []).map((r) => ({
      key: r.id,
      label: [r.name, r.countryCode === "US" ? r.region : r.country].filter(Boolean).join(", ") + (r.beside ? ` (${t("near {place}", { place: r.beside })})` : ""),
      lat: r.lat,
      lon: r.lon,
      country: r.countryCode,
    })),
  ];
  const state = searchState([places, ...(addressQuery ? [{ ...addresses, data: addresses.data?.matches }] : [])]);
  const [searching, lost] = [term.length >= 2 && state === "waits", state === "failed"];
  const found = !editing || term.length < 2 || searching ? null : choices.length ? t.plural(choices.length, "{n} place found", "{n} places found") : lost ? t("The search didn't work just now. Check your connection and try again.") : t("No places match “{term}”.", { term });
  const validDate = /^\d{4}-\d\d-\d\d$/.test(date) && date >= FIRST_DATE && !!max && date <= max;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validDate) onSubmit();
  };

  return (
    <Sections className="print:hidden">
      <form onSubmit={submit} className="page-section" aria-label={t("Storm history report")}>
        <div className="grid gap-3 sm:grid-cols-[1fr_11rem]">
          <div ref={box} className="min-w-0">
            <Told>{found}</Told>
            <label id="history-place-label" htmlFor="history-place" className="note mb-1.5 block">
              {t("Address or place")}
            </label>
            {!editing ? (
              <button
                id="history-place"
                type="button"
                aria-labelledby="history-place-label history-place"
                onClick={() => setEditing(true)}
                className="flex min-h-9 w-full min-w-0 items-center gap-2 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-left text-sm text-ink hover:border-line-strong max-[17rem]:flex-wrap max-[17rem]:py-2 pointer-coarse:min-h-11"
              >
                <MapPin className="size-4 shrink-0 text-ink-2" aria-hidden />
                <span className="min-w-0 flex-1 truncate max-[17rem]:flex-auto max-[17rem]:whitespace-normal">{place.label}</span>
                <span className="shrink-0 note">{t("Change")}</span>
              </button>
            ) : (
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-2" aria-hidden />
                <input
                  id="history-place"
                  autoFocus
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") close(0);
                    if (e.key !== "Enter") return;
                    // Never a report for the place that was there before: the first match, once there is one.
                    e.preventDefault();
                    const first = !searching && text.trim() === term && choices[0];
                    if (first) {
                      setPlace(first);
                      close(0);
                    }
                  }}
                  placeholder={t("123 Main St, Springfield, IL, or a town")}
                  className={`${INPUT} pl-9`}
                  autoComplete="off"
                />
              </div>
            )}
            {editing && term.length >= 2 && (
              <ul className="mt-1 max-h-64 divide-y divide-line overflow-y-auto rounded-[var(--radius-control)] border border-line">
                {searching && (
                  <li className="p-2">
                    <Skeleton className="h-5 w-40" />
                  </li>
                )}
                {!searching && choices.length === 0 && (
                  <li className="px-3 py-2 note">
                    {found} {addressQuery || lost ? null : t("For a street address, start with the house number.")}
                  </li>
                )}
                {choices.map((c) => (
                  <li key={c.key}>
                    <button
                      type="button"
                      className="flex min-h-9 w-full items-center gap-2 px-3 text-left text-sm text-ink hover:bg-surface-2 pointer-coarse:min-h-11"
                      onClick={(e) => {
                        setPlace(c);
                        close(e.detail);
                      }}
                    >
                      <MapPin className="size-4 shrink-0 text-ink-2" aria-hidden />
                      <span className="truncate">{c.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {editing && !!places.data?.length && <PlaceCredit className="mt-1.5" />}
          </div>
          <div>
            <label htmlFor="history-date" className="note mb-1.5 block">
              {t("Date of the storm")}
            </label>
            <input id="history-date" type="date" min={FIRST_DATE} max={max} value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} required />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="submit" variant="primary" disabled={!validDate}>
            {t("Make the report")}
          </Button>
          <p className="note">{t("Any day since {year}. A storm day runs from 12:00 to 12:00 UTC, early morning to early morning in the U.S.", { year: FIRST_DATE.slice(0, 4) })}</p>
        </div>
      </form>
    </Sections>
  );
}


// ─── The report ─────────────────────────────────────────────────────────────

function Report({ query, h }: { query: Query; h: StormHistory }) {
  const t = useT();
  const lang = useLang();
  const units = useAppStore((s) => s.units);
  const locale = localeFor(lang);
  const zone = h.timeZone ?? undefined;
  const [copied, setCopied] = useState(false);
  const now = useNow();

  const time = (iso: string, withDay = false) =>
    new Intl.DateTimeFormat(
      locale,
      withClock({
        // A record of the place, so always in its own zone, which is named.
        timeZone: zone,
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
        ...(withDay && { month: "short", day: "numeric" }),
      }),
    ).format(Date.parse(iso));
  const longDate = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(Date.parse(`${h.date}T12:00:00Z`));
  const metric = units.precip === "mm";
  const hailText = (inches: number) => (metric ? `${Math.round(inches * 25.4)}\u00a0mm` : `${inches.toFixed(2)}\u00a0in`);
  const windText = (mph: number) => formatters(units).wind(mph * MPH_TO_MS);
  const miles = units.distance === "mi";
  const dist = (km: number) => (miles ? `${(km / 1.609344).toFixed(1)}\u00a0mi` : `${km.toFixed(1)}\u00a0km`);
  const near = miles ? `${Math.round(NEAR_KM / 1.609344)}\u00a0mi` : `${NEAR_KM}\u00a0km`;
  const radius = miles ? `${REPORT_RADIUS_MI}\u00a0mi` : `${Math.round(REPORT_RADIUS_MI * 1.609344)}\u00a0km`;
  const sizeName = (inches: number) => {
    const n = hailSizeName(inches);
    return n ? t(n) : null;
  };
  const radarName = (icao: string) => {
    const s = getSite(icao);
    return s ? `${icao}, ${s.place}, ${s.state}` : icao;
  };

  /** A tile whose archive couldn't be read: a dash, never "None". */
  const unread = (part: string) => (h.missing.includes(part) ? { value: "—", sub: t("Couldn't be read") } : null);

  const verdict = h.hail
    ? h.hail.inches >= 1
      ? t("Radar estimated hail up to {size} ({name}) in storms that passed over this place.", {
          size: hailText(h.hail.inches),
          name: sizeName(h.hail.inches) ?? "",
        })
      : t("Radar estimated small hail, up to {size}, in storms that passed over this place.", { size: hailText(h.hail.inches) })
    : h.missing.includes("radar")
      ? t("The radar's hail estimates couldn't be read right now.")
      : t("Radar didn't estimate hail in any storm that passed within {near} of this place.", { near });

  const radarLink = h.peak
    ? `/?${new URLSearchParams({ mode: "severe", lat: h.place.lat.toFixed(4), lon: h.place.lon.toFixed(4), name: query.name, at: new Date(Math.floor(Date.parse(h.peak) / 60_000) * 60_000).toISOString().slice(0, 16) + "Z" })}`
    : null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the address bar still has it */
    }
  };

  return (
    <article aria-labelledby="history-title">
      <Sections className="print:border-t-0">
        <header className="page-section">
          <p className="note">{t("Storm history report")}</p>
          <h2 id="history-title" data-report tabIndex={-1} className="mt-0.5 outline-none text-[1.4375rem] leading-[1.8125rem] font-[650] tracking-[-0.018em] text-ink">
            {query.name}
          </h2>
          <p className="mt-0.5 text-sm text-ink-2">
            {longDate}, {h.place.lat.toFixed(3)}, {h.place.lon.toFixed(3)}
          </p>
          <p className="mt-0.5 note">
            {t("Storm day: {start} to {end}", {
              start: time(h.start, true),
              end: time(h.end, true),
            })}
          </p>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-ink">{verdict}</p>
          <div className="mt-3 flex flex-wrap gap-2 print:hidden">
            <Button size="sm" variant="secondary" onClick={() => window.print()}>
              <Printer className="size-4" aria-hidden /> {t("Print or save as PDF")}
            </Button>
            <Button size="sm" variant="ghost" onClick={copyLink}>
              <Link2 className="size-4" aria-hidden /> {copied ? t("Link copied") : t("Copy link")}
            </Button>
          </div>

        {h.missing.length > 0 && (
          <p className="note mt-4 rounded-[var(--radius-control)] border border-caution/40 bg-caution/10 px-3 py-2">
            {t("Not available right now: {sources}.", {
              sources: h.missing.map((m) => t(MISSING[m] ?? m)).join(", "),
            })}
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-line pt-4 sm:grid-cols-4 print:grid-cols-4">
          <Tile label={t("Radar hail estimate")} value={h.hail ? hailText(h.hail.inches) : t("None")} sub={h.hail ? sizeName(h.hail.inches) : t("within {near}", { near })} {...unread("radar")} />
          <Tile
            label={t("Largest hail reported")}
            value={h.largestHailReport?.magnitude != null ? hailText(h.largestHailReport.magnitude) : t("None")}
            sub={
              h.largestHailReport
                ? t("{distance} away", {
                    distance: dist(h.largestHailReport.distanceMi * 1.609344),
                  })
                : t("within {radius}", { radius })
            }
            {...unread("reports")}
          />
          <Tile label={t("Warnings here")} value={String(h.warnings.length)} sub={h.warnings.length ? warningSummary(h, lang) : t("None covered this place")} {...unread("warnings")} />
          <Tile label={t("Storm reports")} value={String(h.reports.length)} sub={t("within {radius}", { radius })} {...unread("reports")} />
        </div>
        </header>

        {h.peak && (
          <Section className="break-inside-avoid" title={t("Radar at the peak")} subtitle={time(h.peak, true)}>
            <figure>
              <div className="relative overflow-hidden rounded-[var(--radius-control)] border border-line bg-surface-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- a remote, generated picture */}
                <img
                  src={radarImageUrl(h.place, h.peak)}
                  alt={t("Radar reflectivity around {place} at {time}", {
                    place: query.name,
                    time: time(h.peak),
                  })}
                  width={800}
                  height={600}
                  className="block h-auto w-full"
                />
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_2px_rgb(0_0_0/0.6)]"
                />
              </div>
              <figcaption className="mt-2 note">{t("NEXRAD base reflectivity and the warnings in effect, about {distance} across. The circle marks the place.", { distance: formatters(units).distanceKm(110) })}</figcaption>
            </figure>
            {radarLink && (
              <Link href={radarLink} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent hover:underline print:hidden">
                <Radar className="size-4" aria-hidden /> {t("Play the radar from this moment")}
              </Link>
            )}
          </Section>
        )}

        {h.timeline.length > 0 && (
          <Section className="break-inside-avoid" title={t("Radar hail estimates over the day")} subtitle={t("Every 10 minutes, storms within {near}", { near })}>
            <HailTimeline h={h} time={time} hailText={hailText} />
            {h.hail && (
              <p className="mt-3 note">
                {t(
                  h.hail.posh != null
                    ? "Peak: {size} at {time}, from {radar}, in a storm {distance} from the place (probability of severe hail {posh}%)."
                    : "Peak: {size} at {time}, from {radar}, in a storm {distance} from the place.",
                  {
                    size: hailText(h.hail.inches),
                    time: time(h.hail.time),
                    radar: radarName(h.hail.radar),
                    distance: dist(h.hail.distanceKm),
                    posh: h.hail.posh ?? "",
                  },
                )}
              </p>
            )}
          </Section>
        )}

        <Section title={t("Storm reports nearby")} subtitle={t("Official National Weather Service reports within {radius}", { radius })}>
          {h.reports.length === 0 ? (
            <p className="text-sm text-ink-2">{h.missing.includes("reports") ? t("The storm reports couldn't be read right now.") : t("No storm reports within {radius} that day.", { radius })}</p>
          ) : (
            <ul className="-mx-1 divide-y divide-line">
              {h.reports.map((r) => (
                <li key={r.id} className="px-1 py-2 break-inside-avoid">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="text-sm font-medium text-ink">{reportLabel(r, hailText, windText, t)}</span>
                    <span className="note tabular">{time(r.time)}</span>
                    <span className="ml-auto note tabular">
                      {t("{distance} away", {
                        distance: dist(r.distanceMi * 1.609344),
                      })}
                    </span>
                  </div>
                  <p className="note">
                    {[placeName(r.place), reportCounty(r.county) && t("{county} County", { county: reportCounty(r.county)! }), reportRegion(r.state, t), r.source && t(sourceLabel(r.source))].filter(Boolean).join(", ")}
                  </p>
                  {r.remark && <p className="mt-0.5 note">{r.remark}</p>}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t("Warnings that covered this place")} subtitle={t("National Weather Service storm-based warnings")}>
          {h.warnings.length === 0 ? (
            <p className="text-sm text-ink-2">{h.missing.includes("warnings") ? t("The warnings couldn't be read right now.") : t("No warning covered this place that day.")}</p>
          ) : (
            <ul className="-mx-1 divide-y divide-line">
              {h.warnings.map((w) => (
                <li key={`${w.office}-${w.phenomena}-${w.issued}`} className="px-1 py-2 break-inside-avoid">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className={cn("text-sm font-medium", w.phenomena === "TO" ? "text-nogo" : "text-ink")}>{eventName(lang, w.name)}</span>
                    <span className="note tabular">
                      {time(w.issued)} – {time(w.expires)}
                    </span>
                  </div>
                  <p className="note">
                    {[
                      t("NWS {office}", { office: w.office }),
                      w.hailInches != null && t("hail up to {size}", { size: hailText(w.hailInches) }),
                      w.windMph != null && t("wind gusts to {speed}", { speed: windText(w.windMph) }),
                      w.tornado && t("tornado: {tag}", { tag: t(w.tornado.toLowerCase()) }),
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </p>
                  {w.key && Date.parse(w.expires) < now && <WhatCameOpener warning={w.key} name={t("{warning}, {time}", { warning: eventName(lang, w.name), time: time(w.issued) })} />}
                  {w.url && (
                    <a href={w.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-xs text-accent hover:underline print:hidden">
                      {t("The warning's text and map")} <ExternalLink className="size-3" aria-hidden />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <footer className="page-section note space-y-2 pt-4">
          <p>
            {t(
              "Radar hail sizes are estimates from the NEXRAD hail detection algorithm for storm cells whose center passed within {near}. They can be off by {size} or more, and hail falls in narrow swaths, so a spot {distance} away can see something different. Storm reports are what spotters, officials and the public told the National Weather Service; most hail is never reported.",
              { near, size: metric ? "25 mm" : t("an inch"), distance: miles ? t("a mile") : t("a kilometer") },
            )}
          </p>
          <p>
            {t(
              "This report is not an official record. The official one is NOAA's Storm Events Database, published a few months after each storm. For an insurance claim, ask what your insurer accepts.",
            )}
          </p>
          <p>
            {t("Sources: NWS storm reports, warnings and NEXRAD storm attributes via the Iowa Environmental Mesonet. Radars read: {radars}.", {
              radars: h.radars.length ? h.radars.join(", ") : t("none in range"),
            })}{" "}
            {t("Made with Storm Central on {date}.", {
              date: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date()),
            })}
          </p>
        </footer>
      </Sections>
    </article>
  );
}

const MISSING: Record<string, string> = {
  radar: "radar hail estimates",
  reports: "storm reports",
  warnings: "warnings",
};

function Tile({ label, value, sub }: { label: string; value: string; sub: string | null }) {
  return <Figure label={label} value={value} sub={sub} className="break-inside-avoid" />;
}

function warningSummary(h: StormHistory, lang: Lang): string {
  const counts = new Map<string, number>();
  for (const w of h.warnings) counts.set(w.name, (counts.get(w.name) ?? 0) + 1);
  return [...counts].map(([name, n]) => (n > 1 ? `${eventName(lang, name)} ×${n}` : eventName(lang, name))).join(", ");
}

const REPORT_KIND: Record<StormHistory["reports"][number]["kind"], string> = {
  tornado: "Tornado",
  funnel: "Funnel cloud",
  hail: "Hail",
  wind: "Wind gust",
  "wind-damage": "Wind damage",
  flood: "Flooding",
  rain: "Heavy rain",
  snow: "Snow",
  other: "",
};

function reportLabel(r: StormHistory["reports"][number], hailText: (i: number) => string, windText: (mph: number) => string, t: ReturnType<typeof useT>): string {
  if (r.kind === "hail" && r.magnitude != null) return t("Hail {size}", { size: hailText(r.magnitude) });
  if ((r.kind === "wind" || r.kind === "wind-damage") && r.magnitude != null && r.unit === "MPH") return t("Wind gust {speed}", { speed: windText(r.magnitude) });
  const known = REPORT_KIND[r.kind];
  return known ? t(known) : r.typeText.charAt(0) + r.typeText.slice(1).toLowerCase();
}


/** Bars: the largest hail estimate per 10 minutes. One series, so no legend; each bar names its value on hover and for screen readers. */
function HailTimeline({ h, time, hailText }: { h: StormHistory; time: (iso: string) => string; hailText: (i: number) => string }) {
  const t = useT();
  const slots = timelineSlots(h.timeline);
  const ceiling = Math.ceil(Math.max(1, ...h.timeline.map((b) => b.inches)));
  // The severe-hail line (1 inch), when the scale goes past it.
  const severe = ceiling > 1 ? 100 / ceiling : null;
  return (
    <div>
      <div className="relative flex h-32 items-end gap-px border-b border-line-strong" role="img" aria-label={t("Radar hail estimates over the day")}>
        {severe != null && (
          <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t border-dashed border-line-strong" style={{ bottom: `${severe}%` }}>
            <span className="absolute -top-4 right-0 text-[0.625rem] text-ink-2">{t("severe (1 in)")}</span>
          </div>
        )}
        {slots.map((b) => (
          <div key={b.time} className="flex h-full min-w-0 flex-1 items-end" title={b.inches != null ? `${time(b.time)}: ${hailText(b.inches)}` : undefined}>
            {b.inches != null && (
              <div
                className="w-full max-w-6 rounded-t-[4px] bg-accent"
                style={{
                  height: `${Math.max(2, (b.inches / ceiling) * 100)}%`,
                }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[0.78125rem] text-ink-2 tabular">
        <span>{time(slots[0]!.time)}</span>
        <span>{t("Top of scale: {size}", { size: hailText(ceiling) })}</span>
        <span>{time(slots.at(-1)!.time)}</span>
      </div>
      <table className="sr-only">
        <caption>{t("Radar hail estimates over the day")}</caption>
        <tbody>
          {h.timeline.map((b) => (
            <tr key={b.time}>
              <th scope="row">{time(b.time)}</th>
              <td>{hailText(b.inches)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
