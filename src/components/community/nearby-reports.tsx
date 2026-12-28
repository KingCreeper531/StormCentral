"use client";

import { BadgeCheck, Binoculars, EyeOff } from "lucide-react";
import Link from "@/components/ui/link";
import { useState } from "react";
import { useFeed } from "@/hooks/later-queries";
import { useFormat } from "@/hooks/use-format";
import { useUsListTells } from "@/hooks/use-us-list";
import { useMagnitude } from "@/hooks/use-magnitude";
import { useFailure } from "@/hooks/use-failure";
import { OFFICIAL_HOURS, useOfficialNear } from "@/hooks/use-official-near";
import { CATEGORIES, type PostDto } from "@/lib/community";
import { badgeFor, isGenericPlace, SEVERITY_LABELS } from "@/lib/spotter-rank";
import { placeName } from "@/lib/feeds/report-words";
import { reportRegion, sourceLabel } from "@/lib/feeds/report-words-more";
import type { StormReport } from "@/lib/feeds/storm-reports";
import { haversineKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { nearbyReports, officialTitle, type NearbyReport } from "@/lib/nearby-reports";
import { remarkText, withoutConfirmed, worthShowing } from "@/lib/nearby-reports-list";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { agoInText } from "@/lib/time";
import { cn } from "@/lib/utils";
import { describeCode } from "@/lib/weather/wmo";
import { useAppStore } from "@/store/app-store";
import { Chapter, HEAD_LINK } from "../daily/chapter";
import { ReportMarkIcon } from "../map/layers/report-mark-icon";
import { TEXT_LINK } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { heldText } from "./automod-notes";
import { useCheckLabel } from "./check-label";
import { trueTime } from "@/lib/feeds/true-time";
import { nearbyFeed } from "./nearby-feed";

/** One report: the sign it has on the map, who saw it, where, what, and what they wrote. */
function Report({ post: p, now }: { post: PostDto; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const cat = CATEGORIES[p.category] ?? CATEGORIES.observation;
  const severity = SEVERITY_LABELS[p.severity];
  const check = useCheckLabel(p.hidden ? undefined : p.check, "mr-2 inline-flex items-center gap-1 font-semibold");
  const snap = p.conditions;
  const handle = p.author.displayName.toLowerCase() !== p.author.username.toLowerCase() ? `@${p.author.username}` : null;
  const distance = p.distanceKm != null ? fmt.distanceKm(p.distanceKm) : null;
  const where = isGenericPlace(p.place) ? distance && t("{distance} away", { distance }) : [p.place, distance].filter(Boolean).join(", ");
  return (
    <article aria-label={t("{category} report by {name}", { category: t(cat.label), name: p.author.displayName })}>
      <header className="mb-[0.4375rem] flex items-start gap-2.5 text-[0.84375rem] leading-[1.125rem] text-ink-2">
        <span className="shrink-0 text-frame [--color-surface-1:var(--color-frame-ink)] in-data-[theme=dark]:text-frame-2 forced-colors:text-[CanvasText]">
          <ReportMarkIcon post={p.category} size={36} />
        </span>
        <span className="min-w-0">
          <span className="block">
            <Link href={`/u/${p.author.username}`} title={handle ?? undefined} className="text-[0.90625rem] font-semibold text-ink hover:underline pointer-coarse:py-2">
              {p.author.displayName}
            </Link>{" "}
            {t(badgeFor(p.author).name)}, <time dateTime={new Date(p.createdAt).toISOString()}>{agoInText(p.createdAt, now, t)}</time>
          </span>
          <span className="block">
            {where && `${where}. `}
            {t(cat.label)}
            {severity && `, ${t(severity).toLowerCase()}`}
          </span>
        </span>
      </header>
      {p.hidden && (
        <p className="note mb-1.5 flex items-start gap-2 border-l-2 border-caution pl-2.5">
          <EyeOff className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {heldText(p, t) ?? t("Hidden from others while moderators review reports about it. Only you can see it.")}
        </p>
      )}
      <p className="line-clamp-5 text-[0.9375rem] leading-[1.3125rem] break-words whitespace-pre-wrap text-ink">{p.body}</p>
      {(p.nws || check.label || snap) && (
        <p className="note mt-1 tabular">
          {p.nws && (
            <span className="mr-2 inline-flex items-center gap-1 font-semibold text-ink">
              <BadgeCheck className="size-4 text-go" aria-hidden />
              {t("Confirmed by NWS")}
            </span>
          )}
          {check.label}
          {snap && (
            <>
              {t("Model at report time")}: {fmt.temp(snap.tempC)}, {t(describeCode(snap.code).label)}
              {snap.windMs != null && `, ${t("wind {speed}", { speed: fmt.wind(snap.windMs) })}`}
              {snap.gustMs != null && ` (${t("gust {speed}", { speed: fmt.wind(snap.gustMs) })})`}
            </>
          )}
        </p>
      )}
      {check.reasons}
    </article>
  );
}

/** One official report, in the same shape: the square sign it has on the map, what, how long ago and where, and what the NWS wrote. */
function Official({ report: r, km, now }: { report: StormReport; km: number; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const title = officialTitle(r, useMagnitude()(r), t);
  const at = Date.parse(r.time);
  const place = [placeName(r.place), reportRegion(r.state, t)].filter(Boolean).join(", ");
  const remark = remarkText(r.remark);
  const exact = r.magnitude == null ? null : r.measured ? t("Measured") : r.measured === false ? t("Estimated") : null;
  const by = [r.source && t(sourceLabel(r.source)), exact?.toLowerCase()].filter(Boolean).join(", ");
  return (
    <article aria-label={t("Official report: {what}", { what: title })}>
      <header className="flex items-start gap-2.5 text-[0.84375rem] leading-[1.125rem] text-ink-2">
        <ReportMarkIcon report={r.kind} size={36} className="shrink-0 text-ink" />
        <span className="min-w-0">
          <span className="block">
            <b className="text-[0.90625rem] font-semibold text-ink">{title}</b>, <time dateTime={r.time}>{agoInText(at, now, t)}</time>
          </span>
          <span className="block">{[place, t("{distance} away", { distance: fmt.distanceKm(km) })].filter(Boolean).join(", ")}</span>
        </span>
      </header>
      {remark && <p className="mt-[0.4375rem] line-clamp-3 text-[0.9375rem] leading-[1.3125rem] break-words text-ink">{remark}</p>}
      <p className="note mt-1 break-words">
        <span className="mr-1.5 font-semibold text-ink">
          <BadgeCheck className="mr-1 inline size-4 align-[-0.2em] text-go" aria-hidden />
          {t("Official NWS report")}
        </span>
        {/* "Bomberos/rescate" is wider than a small phone with large text: it may break after the slash. */}
        {by.replaceAll("/", "/\u200b")}
      </p>
    </article>
  );
}

const Entry = ({ item, now }: { item: NearbyReport; now: number }) => (item.kind === "lsr" ? <Official report={item.report} km={item.km} now={now} /> : <Report post={item.post} now={now} />);

/** At first, and after "Show more". */
const FEW = 3;
const MANY = 15;
const NONE: PostDto[] = [];
/** "The nearest one right now" from further away than 250 miles is of no use to anybody. */
const NEAREST_KM = 402;

/**
 * What people saw around the place in the last day: the National Weather Service's official storm reports with our
 * own spotters' posts among them, each marked as what it is. One under the other in a column, side by side across the page.
 */
export function NearbyReports({ now, className }: { now: number; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const loc = useAppStore((s) => s.location);
  const radiusKm = useAppStore((s) => s.radiusKm);
  const setComposerOpen = useAppStore((s) => s.setComposerOpen);
  const radius = fmt.distanceKm(Math.round(radiusKm));
  const feed = useFeed(nearbyFeed(loc, radiusKm));
  const official = useOfficialNear(loc, radiusKm);
  // The page's minute can be older than the answer: that isn't from the future.
  const checked = trueTime(official.dataUpdatedAt);
  // The official ones are the National Weather Service's, which has them from the US only.
  const tells = useUsListTells(loc, radiusKm);
  // Another place starts with the few again.
  const here = `${loc.lat},${loc.lon}`;
  const [opened, setOpened] = useState<string | null>(null);
  const open = opened === here;

  const posts = feed.data?.pages[0]?.posts ?? NONE;
  const all = nearbyReports(withoutConfirmed(official.data?.reports ?? [], posts), posts, loc, { radiusKm, now, hours: OFFICIAL_HOURS });
  const shown = worthShowing(all, open ? MANY : FEW, now);
  // Not `isLoading`: without a connection a question only waits, and that there are no reports isn't known then either.
  const [officialFailed, feedFailed] = [useFailure("official", official), useFailure("feed", feed)];
  const waiting = (official.isPending && !officialFailed) || (COMMUNITY_ENABLED && feed.isPending && !feedFailed);
  const failed = [officialFailed && { error: officialFailed, what: "the NWS storm reports" }, feedFailed && { error: feedFailed, what: "the spotter posts" }].filter((x) => !!x);

  // With nothing from the last day: the latest there is, so that it can be seen that somebody looks, and when.
  const nearest = official.data?.nearest;
  const last: NearbyReport | undefined = posts[0]
    ? { kind: "post", id: posts[0].id, at: posts[0].createdAt, km: posts[0].distanceKm ?? 0, post: posts[0] }
    : nearest && haversineKm(loc, nearest) <= NEAREST_KM
      ? { kind: "lsr", id: nearest.id, at: Date.parse(nearest.time), km: haversineKm(loc, nearest), report: nearest }
      : undefined;

  return (
    <Chapter
      name={t("Reports near you")}
      subtitle={t("Last {n} hours, {radius}", { n: OFFICIAL_HOURS, radius })}
      className={className}
      action={
        COMMUNITY_ENABLED && (
          <Link href="/community" className={HEAD_LINK}>
            {t("Spotter network")}
          </Link>
        )
      }
    >
      {all.length ? (
        <div className="@container">
          <ul className={cn("grid", !open && shown.length > 1 && "@min-[52rem]:grid-flow-col @min-[52rem]:auto-cols-fr @min-[52rem]:gap-x-12")}>
            {shown.map((r) => (
              <li key={`${r.kind}-${r.id}`} className={cn("min-w-0 border-t border-line py-3.5 first:border-t-0 first:pt-0", !open && "last:pb-0 @min-[52rem]:border-t-0 @min-[52rem]:py-0")}>
                <Entry item={r} now={now} />
              </li>
            ))}
          </ul>
          {(all.length > FEW || open) && (
            <button type="button" aria-expanded={open} onClick={() => setOpened(open ? null : here)} className={cn(TEXT_LINK, !open && "mt-2")}>
              {open ? t("Show less") : t("Show more reports")}
            </button>
          )}
          {tells !== "all" && <p className="note mt-3">{t("The official reports are from the US only.")}</p>}
          {open && all.length > MANY && <p className="note mt-1">{t("The radar map has every official report of the last hours.")}</p>}
        </div>
      ) : waiting ? (
        <div role="status" aria-label={t("Loading reports…")} className="space-y-2">
          <Skeleton className="h-9 w-56 max-w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : (
        // With one of the two missing it isn't known that there are none.
        !failed.length && (
          <div className="@container">
            <div className={cn("grid gap-y-4", last && "@min-[52rem]:grid-cols-2 @min-[52rem]:gap-x-12")}>
              <div className="flex items-start gap-3">
                <Binoculars className="mt-0.5 size-[1.375rem] shrink-0 text-ink-2" aria-hidden />
                <div className="min-w-0">
                  <p className="text-[0.9375rem] leading-[1.3125rem] font-semibold text-ink">{t(tells === "all" ? "No reports within {radius} in the last {n} hours" : tells === "us" || !COMMUNITY_ENABLED ? "No US reports within {radius} in the last {n} hours" : "No spotter reports within {radius} in the last {n} hours", { radius, n: OFFICIAL_HOURS })}</p>
                  <p className="note mt-1">
                    {tells && `${t(COMMUNITY_ENABLED ? "Neither the National Weather Service nor our spotters." : "The National Weather Service has none.")} `}
                    {tells !== "all" && `${t("The official reports are from the US only.")} `}
                    {t("Checked {ago}.", { ago: agoInText(checked, Math.max(now, checked), t) })}
                  </p>
                  {COMMUNITY_ENABLED && (
                    <button type="button" onClick={() => setComposerOpen(true)} className={TEXT_LINK}>
                      {t("Report what you see")}
                    </button>
                  )}
                </div>
              </div>
              {last && (
                <div className="min-w-0 border-t border-line pt-3.5 @min-[52rem]:border-t-0 @min-[52rem]:pt-0">
                  <h3 className="label mb-2">{t(last.kind === "post" ? "The last one here" : "The nearest one right now")}</h3>
                  <Entry item={last} now={now} />
                </div>
              )}
            </div>
          </div>
        )
      )}
      {failed.map((f) => (
        <ErrorNote key={f.what} error={f.error} what={f.what} />
      ))}
    </Chapter>
  );
}
