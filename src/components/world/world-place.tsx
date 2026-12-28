"use client";

import { Globe, TriangleAlert } from "lucide-react";
import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldPlace, useWorldWords } from "@/hooks/use-world-warnings";

import { nobodyWarns } from "@/lib/abroad-words";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { bestLang, issuedOf, leadsWith, levelOf, tellsText, titleOf, whenOf } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";
import { NO_LEVEL } from "../map/layers/world-warnings-style";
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
  // Basel, beside Germany, isn't Germany's: then the first word is that its own country's aren't here.
  const home = data.home === "ours";
  const mine = data.sources.filter((s) => home && (data.country ? s.countries.includes(data.country) : true));
  const without = t("We don't get this country's official warnings. There may be some.");
  /** The bold line where nothing holds the place: "none" only when each list that counts is new and whole. */
  const say =
    data.home === "without"
      ? without
      : !home
        ? t("We can't tell which country's warnings count here. There may be some we don't have.")
        : mine.some((s) => s.tells.is === "partial" && s.tells.unread)
          ? t("We may be missing a warning here: not all could be read.")
          : mine.some((s) => s.tells.is === "partial")
            ? t("Some warnings of {issuer} can't be placed. There may be one here.", { issuer: mine.find((s) => s.tells.is === "partial")!.issuer })
            : mine.length && mine.every((s) => s.tells.is === "whole")
              ? data.country
                ? t("No warning from the weather service of {country} here right now", { country: new Intl.DisplayNames([t.locale], { type: "region" }).of(data.country)! })
                : t("No official warning here right now")
              : null;
  return (
    <section aria-label={t("Official warnings here")} className={cn("flex items-start gap-2.5 border-t border-line py-2.5 text-[0.90625rem] leading-[1.1875rem]", className)}>
      <Icon className="mt-0.5 size-[1.3125rem] shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <h2 className="font-semibold">{here.length ? t("Official warnings here") : (say ?? tellsText(own, now, t))}</h2>
        {here.length > 0 && data.home === "unsure" && <p>{t("We can't tell which country's warnings count here. There may be some we don't have.")}</p>}
        {/* Right under it: what that country's list never has. */}
        {home && own.leavesOut && <p className="text-ink-2">{t(own.leavesOut)}</p>}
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
                {(here.length > 0 || say != null || s !== own) && tellsText(s, now, t)} {s.undrawn.length > 0 && t("Their places: {places}.", { places: s.undrawn.slice(0, 12).join(", ") })} {s.leavesOut && !(home && s === own) && t(s.leavesOut)}
              </p>
              <SourceCredit source={s} />
            </div>
          ))}
          {data.without && home && <p>{t("Part of what's nearby is in a country whose warnings we don't have.")}</p>}
          <p>
            {t("These warnings can be some minutes late. In danger, follow the local authorities.")} {t("No notifications come for these warnings.")}
          </p>
        </div>
      </div>
    </section>
  );
}

/** What holds at the place now or soon, as long as our server still says so. */
function useHere(unanswered: boolean) {
  const now = useNow(60_000);
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, !unanswered || nobodyWarns(loc));
  const fresh = data && now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? data : undefined;
  return { now, here: (fresh?.warnings ?? []).filter((w) => !w.near && (!w.ends || !isPast(Date.parse(w.ends), now))), sources: fresh?.sources ?? [] };
}

/**
 * First on the page: a warning of a level that its country's entry says leads (Germany's red and violet), in the
 * issuer's words. Never "take cover" by a judgment of ours.
 */
export function WorldLead({ unanswered = false }: { unanswered?: boolean }) {
  const t = useT();
  const { now, here, sources } = useHere(unanswered);
  // What has begun before what hasn't, else its own order.
  const lead = here.filter((w) => w.leads).sort((a, b) => Number(Date.parse(a.begins ?? "") > now) - Number(Date.parse(b.begins ?? "") > now))[0];
  const words = useWorldWords(lead?.id ?? null).data?.words;
  if (!lead) return null;
  const source = sources.find((s) => s.id === lead.source)!;
  const lang = bestLang(Object.keys(lead.names), t)!;
  const text = words?.find((w) => w.lang === lang);
  return (
    <section aria-label={text?.headline ?? lead.names[lang]} className="border-b border-line px-4 py-4 md:px-6" style={{ borderLeft: `10px solid ${lead.level!.color}` }}>
      <p className="font-semibold">{[titleOf(lead, t), levelOf(lead, source.issuer, t)].filter(Boolean).join(" · ")}</p>
      <h1 lang={lang} dir="auto" className="my-1 text-[1.625rem] leading-[1.15] font-bold tracking-[-0.02em] break-words">
        {text?.headline ?? lead.names[lang]}
      </h1>
      <p className="font-semibold tabular">{whenOf(lead, source.zone, now, t)}</p>
      {lead.maybeWithdrawn && <p>{t("It may have been withdrawn. Until you know, act as if it's on. Check with {issuer}.", { issuer: source.issuer })}</p>}
      {text && (
        <div lang={lang} dir="auto" className="mt-1.5 space-y-1.5 text-[0.90625rem] leading-[1.3125rem] break-words whitespace-pre-line">
          <p>{text.description}</p>
          {text.instruction && <p>{text.instruction}</p>}
        </div>
      )}
      <p className="mt-1.5 text-[0.8125rem] text-ink-2">{issuedOf(lead, source.issuer, source.zone, now, t)}</p>
    </section>
  );
}

/** The one line of the phone's closed sheet: that there is a warning, and which. `otherwise`: with none here, or none known. */
export function WorldPeek({ unanswered = false, onPress, otherwise }: { unanswered?: boolean; onPress: () => void; otherwise: React.ReactNode }) {
  const t = useT();
  const { now, here, sources } = useHere(unanswered);
  const top = here[0];
  if (!top) return otherwise;
  const source = sources.find((s) => s.id === top.source)!;
  const { lang, name, own } = leadsWith(top, source, t);
  const level = levelOf(top, source.issuer, t);
  return (
    <button type="button" onClick={onPress} className="flex min-h-14 min-w-0 flex-1 items-center gap-x-2.5 pl-4 text-left">
      <span aria-hidden className="mt-4 size-3 shrink-0 self-start rounded-[3px] border border-black/40" style={{ background: top.level?.color ?? NO_LEVEL }} />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] leading-[1.25rem] font-semibold break-words text-ink">
          {own ? <span lang={lang}>{name}</span> : titleOf(top, t)}
          {level && ` · ${level}`}
        </span>
        <span className="block text-[0.8125rem] leading-[1.125rem] break-words text-ink-2 tabular">{whenOf(top, source.zone, now, t)}</span>
      </span>
      {here.length > 1 && <span className="shrink-0 pr-1 text-xs text-ink-2 tabular">{t.plural(here.length - 1, "and {n} more", "and {n} more")}</span>}
    </button>
  );
}

/** Any of the three, for pages that only have this name in their first code (opening/world-part). */
export function WorldPart({ is, ...props }: { is: "first" | "line" | "place"; className?: string; unanswered?: boolean; onPress?: () => void; otherwise?: React.ReactNode }) {
  if (is === "first") return <WorldLead unanswered={props.unanswered} />;
  if (is === "line") return <WorldPeek unanswered={props.unanswered} onPress={props.onPress!} otherwise={props.otherwise} />;
  return <WorldPlace className={props.className} unanswered={props.unanswered} otherwise={props.otherwise} />;
}
