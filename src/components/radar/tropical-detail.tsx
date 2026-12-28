"use client";

import type { PlaceZone } from "@/lib/clock";
import { ExternalLink, X } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import type { TropicalStorm } from "@/lib/feeds/tropical";
import { stormTitle } from "@/lib/feeds/tropical-parse";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { clockIn, dayUnlessToday, fmtIn, issuedIn } from "@/lib/weather/view";
import { IconButton } from "../ui/button";
import { IntensitySwatch, intensityName, ktToMs, movementText, positionText } from "./tropical-list";

function Fact({ label, sub, children }: { label: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="label">{label}</dt>
      <dd className="mt-0.5 text-lg leading-6 font-medium break-words text-ink tabular">{children}</dd>
      {sub && <dd className="text-xs text-ink-3 tabular">{sub}</dd>}
    </div>
  );
}

/** Weekday formatters by zone and locale; a 5-day forecast needs the day as well as the clock. */
const weekdays = new Map<string, Intl.DateTimeFormat>();
function weekday(tz: PlaceZone, iso: string, locale: string) {
  const key = `${tz ?? ""}|${locale}`;
  let f = weekdays.get(key);
  if (!f) {
    try {
      f = fmtIn(tz, { weekday: "short" }, locale);
    } catch {
      f = fmtIn(undefined, { weekday: "short" }, locale); // unknown zone name: device clock
    }
    weekdays.set(key, f);
  }
  return f.format(new Date(iso));
}

/**
 * One tropical cyclone: intensity facts, the NHC forecast as a timeline and a
 * link to the advisory. Unstyled container: the caller places it (map
 * overlay on desktop, inside the bottom sheet on phones).
 */
export function TropicalDetail({
  storm: s,
  timeZone,
  now,
  onClose,
  className,
}: {
  storm: TropicalStorm;
  now: number;
  /** IANA zone of the selected location; times use the device's zone when omitted. */
  timeZone: PlaceZone;
  onClose?: () => void;
  className?: string;
}) {
  const fmt = useFormat();
  const t = useT();
  const issued = s.advisory?.issued ?? s.updated;
  const status = intensityName(s.label, false, t);
  const title = stormTitle(s.classification, s.name, t);
  const clock = (iso: string) => clockIn(timeZone, iso, t.locale);

  return (
    <div className={cn("min-w-0", className)} role="dialog" aria-label={title}>
      <div className="flex items-start gap-3">
        <IntensitySwatch label={s.label} className="mt-2" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base leading-6 font-semibold text-ink">{title}</h3>
          <p className="mt-0.5 text-xs text-ink-3">{s.guam ? t("National Weather Service, Guam") : s.basin ? t("National Hurricane Center, {basin}", { basin: t(s.basin) }) : t("National Hurricane Center")}</p>
          {s.updated && <p className="text-xs text-ink-3 tabular">{s.guam ? t("Position from {time}", { time: issuedIn(timeZone, s.updated, now, t) }) : t("Updated {time}", { time: clock(s.updated) })}</p>}
        </div>
        {onClose && (
          <IconButton label={t("Close storm")} size="sm" onClick={onClose} className="-mt-1 -mr-1.5">
            <X className="size-4" aria-hidden />
          </IconButton>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-4 max-[17rem]:grid-cols-1 gap-y-3 border-t border-line pt-3">
        {s.category != null ? (
          <Fact label={t("Category")}>{s.category}</Fact>
        ) : (
          <Fact label={t("Classification")}>{status ?? (s.classification || "—")}</Fact>
        )}
        <Fact label={t("Max wind")} sub={!s.guam && s.windKt != null && fmt.units.wind !== "kn" ? `${Math.round(s.windKt)}\u00a0kt` : undefined}>
          {fmt.wind(ktToMs(s.windKt))}
        </Fact>
        {!s.guam && <Fact label={t("Pressure")}>{fmt.pressure(s.pressureMb)}</Fact>}
        <Fact label={t("Movement")}>{movementText(s.movement, fmt, t)}</Fact>
        <Fact label={t("Position")}>{positionText(s.lat, s.lon, t)}</Fact>
        <Fact label={t("Last advisory")} sub={s.advisory?.number ? t("Advisory {n}", { n: s.advisory.number }) : undefined}>
          {issued ? [dayUnlessToday(timeZone, new Date(issued), now, t.locale), clock(issued)].filter(Boolean).join(" ") : "—"}
        </Fact>
      </dl>

      {s.forecast.length > 0 && (
        <div className="mt-3 border-t border-line pt-3">
          <h4 className="text-[0.8125rem] font-semibold text-ink">{t("Forecast")}</h4>
          <table className="mt-1.5 w-full text-[0.8125rem] tabular">
            <thead>
              <tr className="text-left">
                <th scope="col" className="label pb-1 font-normal">
                  {t("Time")}
                </th>
                <th scope="col" className="label pb-1 font-normal">
                  {t("Intensity")}
                </th>
                <th scope="col" className="label pb-1 text-right font-normal">
                  {t("Wind")}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {s.forecast.map((p, i) => (
                <tr key={`${p.tau ?? i}-${p.lat}-${p.lon}`}>
                  <td className="py-1.5 pr-2 text-ink-2">{p.time ? `${weekday(timeZone, p.time, t.locale)} ${clock(p.time)}` : p.tau != null ? `+${p.tau} h` : "—"}</td>
                  <td className="py-1.5 pr-2 text-ink">
                    <span className="inline-flex items-center gap-1.5">
                      <IntensitySwatch label={p.label} />
                      {intensityName(p.label, true, t) ?? "—"}
                    </span>
                  </td>
                  <td className="py-1.5 text-right whitespace-nowrap text-ink">{fmt.wind(ktToMs(p.windKt))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 border-t border-line pt-3">
        {s.guam ? (
          <div className="space-y-2 text-xs leading-[1.125rem] text-ink-2">
            {s.guam.last && <p className="font-medium text-ink">{t("Guam said this is its last advisory on this storm. The storm can go on elsewhere.")}</p>}
            {s.guam.watches ? (
              <>
                <h4 className="text-[0.8125rem] font-semibold text-ink">{t("Watches and warnings")}</h4>
                <p lang="en" className="whitespace-pre-line">
                  {s.guam.watches}
                </p>
              </>
            ) : (
              <p>{t("The advisory names no watches or warnings.")}</p>
            )}
            <p>{t("The mark shows where the storm was at that time. We have no forecast track for it.")}</p>
          </div>
        ) : (
          <p className="text-xs text-ink-3">{t("The cone shows the probable track of the center, not the size of the storm.")}</p>
        )}
        {s.advisoryUrl && (
          <a
            href={s.advisoryUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-2 inline-flex items-center gap-1.5 text-[0.8125rem] font-medium text-[color-mix(in_srgb,var(--color-accent)_80%,var(--color-ink))] hover:underline pointer-coarse:min-h-11"
          >
            {s.guam ? t("National Weather Service, Guam") : s.advisory?.number ? t("NHC advisory {n}", { n: s.advisory.number }) : t("NHC advisory")}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}
