"use client";

import { Globe, TriangleAlert } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldPlace } from "@/hooks/use-world-warnings";

import { nobodyWarns } from "@/lib/abroad-words";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { tellsText } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";
import { SourceCredit, WorldWarningItem } from "./warning-item";

/**
 * At a place abroad: that country's own warnings, or what can be said without any. `otherwise`: the line that stands there
 * for every country whose warnings we don't have, and while nothing is known.
 */
export function WorldPlace({ className, unanswered = false, otherwise }: { className?: string; /** The NWS hasn't said whether it warns here: then only where it surely doesn't. */ unanswered?: boolean; otherwise: React.ReactNode }) {
  const t = useT();
  const now = useNow(60_000);
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, !unanswered || nobodyWarns(loc));
  // Our server no longer answers: what was out then isn't told as if it were now.
  if (!data?.sources.length || now - trueTime(dataUpdatedAt) > TOO_OLD_MS) return otherwise;
  const out = data.warnings.filter((w) => !w.ends || !isPast(Date.parse(w.ends), now));
  const here = out.filter((w) => !w.near);
  const near = out.filter((w) => w.near);
  const own = data.sources[0]!;
  const of = (id: string) => data.sources.find((s) => s.id === id)!;
  const Icon = here.length ? TriangleAlert : Globe;
  // Not at home in any of these countries (Basel, beside Germany): then the first word is that its own aren't here.
  const home = data.country != null && own.countries.includes(data.country);
  const say = !home ? t("We don't get official warnings from here.") : own.tells.is === "whole" || own.tells.is === "partial" ? t("No warning of {issuer} holds here", { issuer: own.issuer }) : null;
  return (
    <section aria-label={t("Official warnings here")} className={cn("flex items-start gap-2.5 border-t border-line py-2.5 text-[0.90625rem] leading-[1.1875rem]", className)}>
      <Icon className="mt-0.5 size-[1.3125rem] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{here.length ? t("Official warnings here") : (say ?? tellsText(own, now, t))}</h2>
        {here.length > 0 && !home && <p>{t("We don't get official warnings from here.")}</p>}
        <div className="divide-y divide-line">
          {here.map((w) => (
            <WorldWarningItem key={w.id} warning={w} source={of(w.source)} now={now} />
          ))}
        </div>
        {near.length > 0 && (
          <>
            <h2 className="mt-2 font-semibold">{t("Official warnings nearby")}</h2>
            <div className="divide-y divide-line">
              {near.map((w) => (
                <WorldWarningItem key={w.id} warning={w} source={of(w.source)} now={now} />
              ))}
            </div>
          </>
        )}
        <div className="mt-1 space-y-1 text-[0.8125rem] leading-[1.125rem] text-ink-2">
          {data.sources.map((s) => (
            <div key={s.id}>
              <p>
                {(here.length > 0 || say != null || s !== own) && tellsText(s, now, t)} {s.undrawn.length > 0 && t("Their places: {places}.", { places: s.undrawn.slice(0, 12).join(", ") })} {s.leavesOut && t(s.leavesOut)}
              </p>
              <SourceCredit source={s} />
            </div>
          ))}
          {data.without && home && <p>{t("Part of what's nearby is in a country whose warnings we don't have.")}</p>}
          <p>
            {t("Can be some minutes late. In danger, follow the local authorities.")} {t("No notifications come for these warnings.")}
          </p>
        </div>
      </div>
    </section>
  );
}
