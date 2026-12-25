"use client";

import { useQuery } from "@tanstack/react-query";
import { useFormat } from "@/hooks/use-format";
import { trueTime } from "@/lib/feeds/true-time";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { dayName, fetchOffice, officeLate } from "@/lib/office-forecast";
import { cn } from "@/lib/utils";
import { issuedIn, untilIn } from "@/lib/weather/view";
import { Section } from "../ui/section";

const ZONE = "Pacific/Pago_Pago";
const celsius = (f: number) => ((f - 32) * 5) / 9;

/**
 * American Samoa without a forecast in numbers: what the weather service's office there has written, as it stands. The
 * highs and lows it gives a number for stand beside it, in the units people chose; the sentences keep theirs.
 */
export function OfficeWords({ at, now, className }: { at: LatLon; now: number; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const { data } = useQuery({
    queryKey: ["office-forecast", at.lat, at.lon] as const,
    queryFn: ({ signal }) => fetchOffice(at, signal),
    staleTime: 10 * 60_000,
    refetchInterval: 15 * 60_000,
    retry: 1,
  });
  if (!data) return null;
  const clock = trueTime(now);
  const old = officeLate(data, clock);
  return (
    <Section aria-label={t("Forecast in words")} title={t("Forecast in words")} subtitle={t("NWS Pago Pago, written {time}", { time: issuedIn(ZONE, data.issued, now, t) })} className={className}>
      <p role="status" className={cn("mb-3 border-l-2 border-caution pl-2.5 note text-ink", old && "font-semibold")}>
        {t("Open-Meteo isn't answering right now, so this is the National Weather Service's forecast.")} {old && t("It was meant until {time}, and a newer one hasn't come.", { time: untilIn(ZONE, data.until, now, t) })}
      </p>
      {t.lang !== "en" && <p className="mb-1 note">{t("In English:")}</p>}
      {data.above.map((line, i) => (
        <p key={i} lang="en" className="mb-1 max-w-[44rem] text-[0.9375rem] leading-[1.375rem] font-semibold text-pretty text-ink">
          {line}
        </p>
      ))}
      {data.periods.length ? (
        <dl lang="en" className="max-w-[44rem] divide-y divide-line">
          {data.periods.map((p, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 py-2.5">
              <dt className="text-[0.96875rem] leading-5 font-semibold text-ink">{dayName(data, p.name, clock)}</dt>
              {(p.high != null || p.low != null) && (
                <dd lang={t.lang} className="row-span-2 text-right text-sm leading-5 text-ink-2 tabular">
                  {p.high != null && <span className="block">{t("High {temp}", { temp: fmt.temp(celsius(p.high)) })}</span>}
                  {p.low != null && <span className="block">{t("Low {temp}", { temp: fmt.temp(celsius(p.low)) })}</span>}
                </dd>
              )}
              <dd className="col-start-1 mt-0.5 text-[0.9375rem] leading-[1.375rem] text-pretty text-ink-2">{p.text}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p lang="en" className="text-[0.9375rem] leading-[1.375rem] whitespace-pre-line text-ink-2">
          {data.text}
        </p>
      )}
    </Section>
  );
}
