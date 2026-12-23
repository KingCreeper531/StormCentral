"use client";

import { BadgeCheck, EyeOff } from "lucide-react";
import Link from "next/link";
import { useFeed } from "@/hooks/queries";
import { useFormat } from "@/hooks/use-format";
import { HELD } from "@/lib/automod/reasons";
import { badgeFor, CATEGORIES, isGenericPlace, SEVERITY_LABELS, type PostDto } from "@/lib/community";
import { useT } from "@/lib/i18n/use-t";
import { agoInText } from "@/lib/time";
import { cn } from "@/lib/utils";
import { describeCode } from "@/lib/weather/wmo";
import { useAppStore } from "@/store/app-store";
import { Chapter, HEAD_LINK } from "../daily/chapter";
import { ReportMarkIcon } from "../map/layers/mark-icons";
import { ErrorNote, Skeleton } from "../ui/misc";
import { useCheckLabel } from "./check-label";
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
          {p.held ? `${t("Waiting for a moderator: only you can see this.")} ${t(HELD[p.held])}` : t("Hidden from others while moderators review reports about it. Only you can see it.")}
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

/** The latest reports from the spotter network around the place. One under the other in a column, side by side across the page. */
export function NearbyReports({ now, className }: { now: number; className?: string }) {
  const t = useT();
  const loc = useAppStore((s) => s.location);
  const radiusKm = useAppStore((s) => s.radiusKm);
  const radius = useFormat().distanceKm(Math.round(radiusKm));
  const feed = useFeed(nearbyFeed(loc, radiusKm));
  const posts = (feed.data?.pages[0]?.posts ?? []).slice(0, 3);
  return (
    <Chapter
      name={t("Reports near you")}
      subtitle={t("Spotter network, {radius}", { radius })}
      className={className}
      action={
        <Link href="/community" className={HEAD_LINK}>
          {t("All reports")}
        </Link>
      }
    >
      {posts.length ? (
        <div className="@container">
          <ul className={cn("grid", posts.length > 1 && "@min-[52rem]:grid-flow-col @min-[52rem]:auto-cols-fr @min-[52rem]:gap-x-12")}>
            {posts.map((p) => (
              <li key={p.id} className="min-w-0 border-t border-line py-3.5 first:border-t-0 first:pt-0 last:pb-0 @min-[52rem]:border-t-0 @min-[52rem]:py-0">
                <Report post={p} now={now} />
              </li>
            ))}
          </ul>
        </div>
      ) : feed.error ? (
        <ErrorNote error={feed.error} what="reports" />
      ) : feed.isLoading ? (
        <div role="status" aria-label={t("Loading reports…")} className="space-y-2">
          <Skeleton className="h-9 w-56 max-w-full" />
          <Skeleton className="h-5 w-full" />
          <Skeleton className="h-5 w-2/3" />
        </div>
      ) : (
        <div>
          <p className="text-sm font-semibold text-ink">{t("No reports within {radius} recently", { radius })}</p>
          <p className="mt-1 text-[0.90625rem] leading-6 text-pretty text-ink-2">{t("Reports posted near this location appear here and on the radar map.")}</p>
        </div>
      )}
    </Chapter>
  );
}
