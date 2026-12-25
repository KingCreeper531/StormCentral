"use client";

import { ChevronDown, Eye, EyeOff, KeyRound } from "lucide-react";
import { useState } from "react";
import { useForecast } from "@/hooks/queries";
import type { Forecast } from "@/lib/api/open-meteo";
import { FORECAST_SOURCES, forecastSource, isForecastSourceId, type ForecastSourceId } from "@/lib/forecast-sources";
import { trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { dataFrom } from "@/lib/own-age";
import { ownOffered } from "@/lib/own-forecast";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { RecordLine } from "../record/record-line";
import { Button } from "../ui/button";
import { ForecastNotice } from "./forecast-notice";
import { rich } from "./rich";

const FIELD =
  "h-9 min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-sm text-ink focus:border-line-strong pointer-coarse:h-11";

/** The person's own Google Weather API key: kept on this device, sent only to Google. */
function GoogleKeyForm({ onDone }: { onDone: () => void }) {
  const t = useT();
  const saved = useAppStore((s) => s.googleKey);
  const setKey = useAppStore((s) => s.setGoogleKey);
  const [draft, setDraft] = useState(saved);
  const [show, setShow] = useState(false);
  return (
    <form
      className="border-t border-line py-3"
      onSubmit={(e) => {
        e.preventDefault();
        setKey(draft);
        onDone();
      }}
    >
      <p className="text-sm font-semibold text-ink">{t("Your Google Weather API key")}</p>
      <p className="mt-0.5 note">
        {t("It stays on this device and goes straight to Google, so it uses your own free allowance (10,000 calls a month).")}{" "}
        {rich(t("In {link}, enable the Weather API, then create a key under APIs & Services → Credentials."), {
          link: (
            <a href="https://console.cloud.google.com/apis/library/weather.googleapis.com" target="_blank" rel="noreferrer" className="text-ink underline underline-offset-2">
              Google Cloud
            </a>
          ),
        })}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <div className="relative min-w-0 flex-1 basis-56">
          <input
            type={show ? "text" : "password"}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="AIza…"
            aria-label={t("Google Weather API key")}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className={cn(FIELD, "w-full pr-10 pointer-coarse:text-base")}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? t("Hide key") : t("Show key")}
            className="absolute inset-y-0 right-0 flex w-9 items-center justify-center text-ink-2 hover:text-ink"
          >
            {show ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
          </button>
        </div>
        <Button type="submit" variant="primary" disabled={!draft.trim()}>
          {t("Save")}
        </Button>
        {saved && (
          <Button
            type="button"
            variant="danger"
            onClick={() => {
              setKey("");
              setDraft("");
            }}
          >
            {t("Remove")}
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * Where the forecast comes from, for the whole app, and how old it is:
 * "Best match, updated just now, Open-Meteo". All of it is the menu that
 * picks another source. Picking Google asks for the person's own key; a
 * source that can't serve this place says so (the page shows Open-Meteo's
 * best match instead).
 */
export function ForecastSource({ f, now, className }: { f: Forecast; now: number; className?: string }) {
  const t = useT();
  const source = useAppStore((s) => s.forecastSource);
  const setSource = useAppStore((s) => s.setForecastSource);
  const hasKey = useAppStore((s) => !!s.googleKey.trim());
  const [keyOpen, setKeyOpen] = useState(false);
  const [offered] = useState(ownOffered);
  // While another source or key loads, the page keeps the last forecast. What that one had to say isn't about this one.
  const loading = useForecast().isPlaceholderData;
  const checking = loading && source === "google" && hasKey && f.source !== "google";
  const showKey = source === "google" && (!hasKey || keyOpen);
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
      {/* Only the mix is counted, not the other sources in the list. */}
      {f.mixed && <RecordLine />}
      {showKey && <GoogleKeyForm onDone={() => setKeyOpen(false)} />}
      {checking && !showKey && (
        <p role="status" className="mb-2 note text-ink">
          {t("Checking your key")}
        </p>
      )}
      {!loading && !showKey && <ForecastNotice f={f} />}
    </div>
  );
}
