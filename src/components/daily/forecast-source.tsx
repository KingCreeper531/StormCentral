"use client";

import { ChevronDown, KeyRound } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForecast } from "@/hooks/queries";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { isForecastSourceId } from "@/lib/forecast-source-ids";
import { forecastSource } from "@/lib/forecast-sources";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { ownThere } from "@/lib/own-offered";
import { dataFrom } from "@/lib/own-age";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { ErrorNote } from "../ui/misc";
import { ForecastNotice } from "./forecast-notice";
import { rich } from "./rich";

/** It waits for an answer of our server anyway, below everything else: nothing stands there until both are in. */
const loadRecordLine = () => import("../record/record-line").then((m) => m.RecordLine);
const loadPicker = () => import("./source-picker").then((m) => m.SourcePicker);
/** Few people ever open it: its code comes then. */
const loadKeyForm = () => import("./google-key-form").then((m) => m.GoogleKeyForm);

/**
 * Where the forecast comes from, for the whole app, and how old it is:
 * "Best match, updated just now, Open-Meteo". All of it is the menu that
 * picks another source. Picking Google asks for the person's own key; a
 * source that can't serve this place says so (the page shows Open-Meteo's
 * best match instead).
 */
export function ForecastSource({ f, now, className }: { f: Forecast; now: number; className?: string }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const source = useAppStore((s) => s.forecastSource);
  const setSource = useAppStore((s) => s.setForecastSource);
  const place = useAppStore((s) => s.location);
  const gone = useAppStore((s) => s.sourceGone);
  const forgetGone = useAppStore((s) => s.forgetSourceGone);
  const hasKey = useAppStore((s) => !!s.googleKey.trim());
  const [keyOpen, setKeyOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const line = useRef<HTMLButtonElement>(null);
  // Whether ours can be offered is asked before the list opens: a row that comes in later would move the one under a finger.
  const [own, setOwn] = useState(false);
  useEffect(() => {
    if (open) return;
    const stop = new AbortController();
    void ownThere(place.lat, place.lon, stop.signal).then((there) => !stop.signal.aborted && setOwn(there));
    return () => stop.abort();
  }, [place, open, f.fetchedAt]);
  // What held when it opened holds until it closes, also when a phone's place moves a little meanwhile.
  const { Part: Picker, failed: noPicker } = useDialogPart(loadPicker, open);
  // While another source or key loads, the page keeps the last forecast. What that one had to say isn't about this one.
  const loading = useForecast().isPlaceholderData;
  const checking = loading && source === "google" && hasKey && f.source !== "google";
  const showKey = source === "google" && (!hasKey || keyOpen);
  const { Part: KeyForm, failed: noForm } = useDialogPart(loadKeyForm, showKey);
  const { Part: RecordLine } = usePart(loadRecordLine, !!f.mixed);
  const minutes = Math.max(0, Math.round((now - f.fetchedAt) / 60_000));
  const from = f.source && isForecastSourceId(f.source) ? t(forecastSource(f.source).short) : f.source === "nws" ? "NWS" : f.source === "eccc" ? "Environment Canada" : f.mixed || f.blended ? t("NOAA via Open-Meteo") : "Open-Meteo";
  const chosen = forecastSource(source);
  const data = dataFrom(f, trueTime(now), t);
  const age = data ? t("made from data of {time}, {source}", { time: data }) : minutes === 0 ? t("updated just now, {source}") : t("updated {n} min ago, {source}", { n: minutes });

  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-x-2">
        <button
          ref={line}
          type="button"
          aria-expanded={open}
          aria-controls={open ? "forecast-sources" : undefined}
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) setOpen(false);
          }}
          className="-mx-1.5 inline-flex min-h-[1.875rem] min-w-0 items-center gap-1.5 rounded-[var(--radius-control)] px-1.5 text-left text-[0.84375rem] leading-[1.125rem] text-ink-2 hover:text-ink pointer-coarse:min-h-11"
        >
          <span className="sr-only">{t("Forecast from")}: </span>
          <span className="min-w-0">
            <b className="mr-0.5 font-semibold text-accent">{t(chosen.label)}</b>{" "}
            {rich(age, { source: <span className="inline-block max-w-full">{from}</span> })}
          </span>
          <ChevronDown className={cn("size-[0.9375rem] shrink-0", open && "rotate-180")} aria-hidden />
        </button>
        {source === "google" && hasKey && (
          <Button size="sm" variant="ghost" onClick={() => setKeyOpen((v) => !v)} aria-expanded={keyOpen}>
            <KeyRound className="size-3.5" aria-hidden />
            {t("Key")}
          </Button>
        )}
      </div>
      {open && Picker && (
        <Picker
          id="forecast-sources"
          lat={place.lat}
          lon={place.lon}
          chosen={source}
          own={own}
          onClose={() => {
            setOpen(false);
            line.current?.focus();
          }}
          onPick={(id) => {
            setSource(id);
            setKeyOpen(false);
            setOpen(false);
            line.current?.focus();
          }}
        />
      )}
      {open && noPicker && <ErrorNote error={new TypeError("offline")} what="the list" />}
      {f.current.heat && <p className="note">{f.current.heat({ t, units })}</p>}
      {/* Only the mix is counted, not the other sources in the list. */}
      {f.mixed && RecordLine && <RecordLine />}
      {showKey && KeyForm && <KeyForm onDone={() => setKeyOpen(false)} />}
      {showKey && noForm && <ErrorNote error={new TypeError("offline")} what="the form" />}
      {checking && !showKey && (
        <p role="status" className="mb-2 note text-ink">
          {t("Checking your key")}
        </p>
      )}
      {!loading && f.source === source && chosen.maker && <p className="mb-1 text-xs leading-[1.125rem] text-ink-2">{t("Model data: {maker}", { maker: chosen.maker })}</p>}
      {/* Another device may have picked one since. */}
      {gone && source === "auto" && !open && (
        <p role="status" className="mb-2 flex flex-wrap items-center gap-x-3 border-l-2 border-caution pl-2.5 note text-ink">
          {t("{source} is no longer in the list. This is Best match now.", { source: gone })}
          <Button size="sm" variant="ghost" onClick={forgetGone}>
            {t("OK")}
          </Button>
        </p>
      )}
      {!loading && !showKey && <ForecastNotice f={f} />}
    </div>
  );
}
