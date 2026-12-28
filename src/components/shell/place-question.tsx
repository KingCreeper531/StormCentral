"use client";

import { useQueryClient } from "@tanstack/react-query";
import { LocateFixed, MapPin, Search, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { TYPE_ON_LINUX, useGeolocate } from "@/hooks/use-geolocate";
import { knownAlerts } from "@/hooks/queries";
import { useQuestionRoom } from "@/hooks/use-question-room";
import { ours } from "@/lib/api/place-names";
import { isExample } from "@/lib/first-visit";
import { useT } from "@/lib/i18n/use-t";
import { desktopBridge } from "@/lib/native/desktop";
import { cn } from "@/lib/utils";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";
import { LiveHere } from "./live-here";
import { usePlaceName } from "./place-header";
import { FOCUS_MS, PLACE_QUESTION as HEADING, toPlace } from "./to-place";

/** More saved places than this are in the search. */
const SAVED = 3;
const ANSWER = "min-h-11 h-auto min-w-0 shrink grow basis-[min(100%,11rem)] py-2 text-[0.9375rem] leading-5 whitespace-normal";

/**
 * Asks a newcomer where they live, once (lib/first-visit), over the weather
 * of the place the app starts with. It isn't a dialog: the page behind it
 * works as always, and choosing a place anywhere answers it. The browser is
 * asked for the location only after "Use my location". It never covers what
 * says whether there's a warning: where there's no room beside that (a small
 * phone, large text), it's a low bar that opens the search, which has "Use my
 * current location" too.
 */
export function PlaceQuestion() {
  const t = useT();
  const place = usePlaceName();
  const saved = useAlertsStore((s) => s.places);
  const example = useAppStore((s) => isExample(s.location));
  const setLocation = useAppStore((s) => s.setLocation);
  const setPaletteOpen = useAppStore((s) => s.setPaletteOpen);
  const { locate, state, error, denied } = useGeolocate({ quick: true });
  const client = useQueryClient();
  const locating = state === "locating";
  // Computers often can't tell where they are, and the desktop app has no website's icon to allow it at: typing leads there, and once it failed.
  const typing = !!error || !!desktopBridge();

  const close = useAppStore((s) => s.setPlaceAsked);
  const box = useRef<HTMLElement>(null);
  const foot = useRef<HTMLSpanElement>(null);
  const said = locating
    ? t("Finding your location…")
    : denied
      ? t("Location is off for Storm Central. Type your town instead, or allow it in your settings.")
      : error === TYPE_ON_LINUX
        ? t(error)
        : error
          ? t("Your location couldn't be found. Type your town instead.")
          : "";
  const room = useQuestionRoom(box, foot, `${t.lang} ${place} ${said} ${saved.length}`);
  const bar = room?.as === "bar";
  // Whoever said no types the town: that search opens by itself, or it was four taps to the weather.
  useEffect(() => {
    if (!denied) return;
    // Not over a warning that stands on the page.
    const { here } = knownAlerts(client, useAppStore.getState().location);
    if (!here.some((a) => a.event.endsWith(" Warning"))) setPaletteOpen("denied");
  }, [denied, client, setPaletteOpen]);
  // Once it has been painted the example's map may come. (Closed or answered sooner: then too.)
  const shown = !!room?.shown;
  useEffect(() => {
    if (!shown) return;
    const go = () => useAppStore.setState({ asksFirst: false });
    const timer = requestAnimationFrame(() => setTimeout(go));
    return () => {
      cancelAnimationFrame(timer);
      go();
    };
  }, [shown]);
  useLayoutEffect(() => () => void setTimeout(toPlace, FOCUS_MS), []);
  // While somebody reads it: the position has its name sooner then.
  useEffect(() => void ours().then((o) => o.readyToName(), () => {}), []);

  const here = (
    <Button key="here" variant={typing ? "secondary" : "primary"} className={ANSWER} onClick={() => void locate()} disabled={locating}>
      <LocateFixed className="size-[1.125rem] shrink-0" aria-hidden />
      {t("Use my location")}
    </Button>
  );
  const type = (
    <Button key="type" variant={typing ? "primary" : "secondary"} className={ANSWER} onClick={() => setPaletteOpen(true)}>
      <Search className="size-[1.125rem] shrink-0" aria-hidden />
      {t("Type your town")}
    </Button>
  );

  return (
    <>
      <span ref={foot} aria-hidden className="pointer-events-none invisible fixed bottom-[calc(var(--tabbar-h)_+_12px)] left-0 md:bottom-6" />
      <section
        ref={box}
        aria-labelledby={HEADING}
        data-chrome
        onKeyDown={(e) => e.key === "Escape" && close()}
        // Unseen until it's known where it has room.
        className={cn(
          "on-frame fixed right-3 left-[calc(var(--rail-w)_+_12px)] z-40 mx-auto max-h-[calc(100dvh-var(--topbar-h)-var(--tabbar-h)-24px)] max-w-[30rem] overflow-y-auto overscroll-contain rounded-[var(--radius-panel)] border border-line-strong shadow-lg print:hidden",
          bar ? "py-1 pr-1 pl-4 md:mr-3 md:max-w-[20rem]" : "p-4 md:p-5",
          !room?.shown && "invisible",
        )}
        style={{ top: room ? room.bottom : undefined, bottom: room ? undefined : 0, transform: room ? "translateY(-100%)" : undefined }}
      >
        {bar ? (
          <div className="flex items-center gap-1">
            <h2 id={HEADING} className="min-w-0 flex-1">
              <button type="button" onClick={() => setPaletteOpen(true)} className="flex min-h-11 w-full items-center gap-2.5 text-left text-base leading-[1.2] font-semibold text-ink [--focus-offset:-3px]">
                <Search className="size-[1.125rem] shrink-0" aria-hidden />
                {t("Where are you?")}
              </button>
            </h2>
            <IconButton label={t("Close")} onClick={close}>
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <h2 id={HEADING} className="text-lg leading-6 font-semibold text-ink">
                  {t("Where are you?")}
                </h2>
                <p className="mt-1 text-sm text-ink-2">{example ? t("This is the weather in {place}, as an example.", { place }) : t("This is the weather in {place}.", { place })}</p>
              </div>
              <IconButton label={t("Close")} onClick={close} className="-mt-1.5 -mr-1.5">
                <X className="size-5" aria-hidden />
              </IconButton>
            </div>
            <div className="mt-3.5 flex flex-wrap gap-2.5">{typing ? [type, here] : [here, type]}</div>
            {example && <LiveHere className="mt-1.5 w-full" />}
          </>
        )}
        {/* Always there, so that what changes in it is read out. */}
        <p role="status" className={cn("text-sm text-ink-2", bar ? "not-empty:pr-3 not-empty:pb-2" : "not-empty:mt-3")}>
          {said}
        </p>
        {!bar && saved.length > 0 && (
          <div className="mt-3.5 border-t border-line pt-3">
            <h3 className="label">{t("Saved places")}</h3>
            <ul className="mt-1.5 flex flex-wrap gap-2">
              {saved.slice(0, SAVED).map((p) => (
                <li key={p.id}>
                  <Button size="sm" className="h-auto min-h-8 whitespace-normal" onClick={() => setLocation({ lat: p.lat, lon: p.lon, name: p.name, country: p.country, source: "search" })}>
                    <MapPin className="size-4 shrink-0" aria-hidden />
                    {p.name}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}
