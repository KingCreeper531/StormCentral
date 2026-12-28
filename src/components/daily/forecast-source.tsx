"use client";

import { ChevronDown, KeyRound } from "lucide-react";
import { useState } from "react";
import { useForecast } from "@/hooks/queries";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { isForecastSourceId, type ForecastSourceId } from "@/lib/forecast-source-ids";
import { FORECAST_SOURCES, forecastSource } from "@/lib/forecast-sources";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { dataFrom } from "@/lib/own-age";
import { ownOffered } from "@/lib/own-offered";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button } from "../ui/button";
import { ErrorNote } from "../ui/misc";
import { ForecastNotice } from "./forecast-notice";
import { rich } from "./rich";

/** It waits for an answer of our server anyway, below everything else: nothing stands there until both are in. */
const loadRecordLine = () => import("../record/record-line").then((m) => m.RecordLine);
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
  const hasKey = useAppStore((s) => !!s.googleKey.trim());
  const [keyOpen, setKeyOpen] = useState(false);
  const [offered] = useState(ownOffered);
  // While another source or key loads, the page keeps the last forecast. What that one had to say isn't about this one.
  const loading = useForecast().isPlaceholderData;
  const checking = loading && source === "google" && hasKey && f.source !== "google";
  const showKey = source === "google" && (!hasKey || keyOpen);
  const { Part: KeyForm, failed: noForm } = useDialogPart(loadKeyForm, showKey);
  const { Part: RecordLine } = usePart(loadRecordLine, !!f.mixed);
  const minutes = Math.max(0, Math.round((now - f.fetchedAt) / 60_000));
  const from = f.source && isForecastSourceId(f.source) ? t(forecastSource(f.source).short) : f.source === "nws" ? "NWS" : f.source === "eccc" ? "Environment Canada" : f.mixed ? t("NOAA via Open-Meteo") : "Open-Meteo";
  const chosen = forecastSource(source);
  const data = dataFrom(f, trueTime(now), t);
  const age = data ? t("made from data of {time}, {source}", { time: data }) : minutes === 0 ? t("updated just now, {source}") : t("updated {n} min ago, {source}", { n: minutes });

  return (
    <div className={cn("min-w-0", className)}>
      <div className="flex flex-wrap items-center gap-x-2">
        <label
          title={t(chosen.note)}
          className="relative -mx-1.5 inline-flex min-h-[1.875rem] min-w-0 items-center gap-1.5 rounded-[var(--radius-control)] px-1.5 text-[0.84375rem] leading-[1.125rem] text-ink-2 hover:text-ink has-focus-visible:outline-2 has-focus-visible:outline-(--color-accent) has-focus-visible:outline-solid pointer-coarse:min-h-11"
        >
          <span aria-hidden className="min-w-0">
            <b className="mr-1.5 font-semibold text-accent">{t(chosen.label)}</b>
            {rich(age, { source: <span className="inline-block max-w-full">{from}</span> })}
          </span>
          <ChevronDown className="size-[0.9375rem] shrink-0" aria-hidden />
          <select
            aria-label={t("Forecast from")}
            className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
            value={source}
            onChange={(e) => {
              setSource(e.target.value as ForecastSourceId);
              setKeyOpen(false);
            }}
          >
            {FORECAST_SOURCES.filter((s) => s.id !== "own" || source === "own" || offered).map((s) => (
              <option key={s.id} value={s.id}>
                {"region" in s ? t("{label} ({region} only)", { label: t(s.label), region: t(s.region) }) : t(s.label)}
              </option>
            ))}
          </select>
        </label>
        <span className="sr-only">{age.replace("{source}", from)}</span>
        {source === "google" && hasKey && (
          <Button size="sm" variant="ghost" onClick={() => setKeyOpen((v) => !v)} aria-expanded={keyOpen}>
            <KeyRound className="size-3.5" aria-hidden />
            {t("Key")}
          </Button>
        )}
      </div>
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
      {!loading && !showKey && <ForecastNotice f={f} />}
    </div>
  );
}
