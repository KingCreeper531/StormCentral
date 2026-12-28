"use client";

import type { PlaceZone } from "@/lib/clock";
import { memo } from "react";
import { useFormat } from "@/hooks/use-format";
import { useMagnitude } from "@/hooks/use-magnitude";
import { CATEGORIES } from "@/lib/community";
import { placeName as stormPlace } from "@/lib/feeds/report-words-more";
import { useT } from "@/lib/i18n/use-t";
import { LSR_HOURS, LSR_SINCE, officialTitle, postTitle, type NearbyReport } from "@/lib/nearby-reports";
import { COMMUNITY_ENABLED } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import { ReportMarkIcon } from "../map/layers/report-mark-icon";
import { Button } from "../ui/button";
import { ErrorNote, Skeleton } from "../ui/misc";
import { EmptyState } from "../ui/empty-state";
import type { Selection, SelectionKind } from "./radar-selection";
import { agoLabel } from "./time-bar";
import type { RadarData } from "./use-radar-data";
import { useWhyNoAnswer } from "./waits";

/** How many the list shows; the newest are what matters while a storm is on. */
const SHOWN = 40;

/** One report: its sign on the map, what happened, who says so and where, and how long ago. */
function Row({ item, now, timeZone, selected, onSelect }: { item: NearbyReport; now: number; timeZone?: PlaceZone; selected: boolean; onSelect: (r: NearbyReport) => void }) {
  const t = useT();
  const fmt = useFormat();
  const magnitude = useMagnitude();
  const official = item.kind === "lsr";
  const title = official ? officialTitle(item.report, magnitude(item.report), t) : postTitle(item.post.body) || t((CATEGORIES[item.post.category] ?? CATEGORIES.observation).label);
  const where = official ? stormPlace(item.report.place) : [item.post.place, fmt.distanceKm(item.km)].filter(Boolean).join(", ");
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(item)}
        aria-current={selected || undefined}
        className={cn(
          "grid min-h-[42px] w-full grid-cols-[24px_minmax(0,1fr)_auto] items-center gap-x-[11px] rounded-[var(--radius-control)] px-2 py-1 text-left transition-colors hover:bg-surface-2 pointer-coarse:min-h-11",
          selected && "bg-surface-3",
        )}
      >
        {official ? <ReportMarkIcon report={item.report.kind} size={24} className="shrink-0" /> : <ReportMarkIcon post={item.post.category} size={24} className="shrink-0" />}
        <span className="min-w-0">
          {/* What a person wrote is read whole, or nearly: half a sentence about a tornado says too little. */}
          <span className="line-clamp-3 text-sm leading-[1.125rem] font-semibold break-words text-ink">{title}</span>
          <span className="line-clamp-2 text-[0.78125rem] leading-4 text-ink-2">{where ? t(official ? "NWS report, {place}" : "Spotter post, {place}", { place: where }) : t(official ? "NWS report" : "Spotter post")}</span>
        </span>
        <span className="text-[0.8125rem] whitespace-nowrap text-ink-2 tabular" title={clockIn(timeZone, item.at, t.locale)}>
          {agoLabel(item.at, now, t)}
        </span>
      </button>
    </li>
  );
}

/**
 * What people saw near the place: the National Weather Service's own storm reports and spotters' posts in one list,
 * the newest first, each one marked as what it is. A press shows it on the map with its detail.
 */
export const ReportsTab = memo(function ReportsTab({ data: d, selection, onFocus }: { data: RadarData; selection: Selection | null; onFocus: (kind: SelectionKind, id: string, lon: number, lat: number) => void }) {
  const t = useT();
  const fmt = useFormat();
  const { layers, nearby, archived, now } = d;
  const official = layers.showStormReports;
  const spotters = layers.showReports && COMMUNITY_ENABLED;
  const waiting = (official && !d.none.lsr) || (spotters && !d.none.posts);
  const [whyOfficial, whyPosts] = [useWhyNoAnswer(d.lsr), useWhyNoAnswer(d.nearPosts)];
  const noOfficial = official && (d.none.lsr ? d.lsr.error : whyOfficial);
  const noPosts = spotters && (d.none.posts ? d.nearPosts.error : whyPosts);
  const failed = !!noOfficial || !!noPosts;
  const pick = (r: NearbyReport) => (r.kind === "lsr" ? onFocus("lsr", r.id, r.report.lon, r.report.lat) : onFocus("post", r.id, r.post.lon, r.post.lat));
  // The NWS's stop at the border.
  const usOnly = official && d.overBorder;
  const within = { distance: fmt.distanceKm(d.radiusKm), place: d.placeName, n: LSR_HOURS };
  return (
    <div className="pt-1">
      {!!noOfficial && (
        <div className="px-4 pt-2 pb-1 md:px-6">
          <ErrorNote error={noOfficial} what="the NWS storm reports" />
        </div>
      )}
      {!!noPosts && (
        <div className="px-4 pt-2 pb-1 md:px-6">
          <ErrorNote error={noPosts} what="the spotter posts" />
        </div>
      )}
      {nearby.length > 0 ? (
        <ul aria-label={t("Reports near {place}", { place: d.placeName })} className="px-2 md:px-4">
          {nearby.slice(0, SHOWN).map((r) => (
            <Row key={`${r.kind}-${r.id}`} item={r} now={d.now} timeZone={d.timeZone} selected={selection?.kind === r.kind && selection.id === r.id} onSelect={pick} />
          ))}
        </ul>
      ) : waiting && !failed ? (
        <div role="status" className="space-y-3 px-4 py-3 md:px-6">
          <span className="sr-only">{t("Loading reports")}</span>
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-[11px]">
              <Skeleton className="size-6 shrink-0 rounded-md" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        // With one of the two missing it isn't known that there are none.
        !failed &&
        (official || spotters) &&
        (now < LSR_SINCE ? (
          <EmptyState title={t("Storm reports don't go back this far.")} />
        ) : (
          <EmptyState title={archived ? t("No storm reports nearby then") : t("No reports nearby")}>
            {t(
              // Whose: elsewhere other people may well have reported something.
              official && spotters
                ? "The US National Weather Service and our spotters have none within {distance} of {place} from the last {n} hours."
                : official
                  ? "The US National Weather Service has none within {distance} of {place} from the last {n} hours."
                  : "Our spotters have none within {distance} of {place} from the last {n} hours.",
              within,
            )}
          </EmptyState>
        ))
      )}
      <div className="space-y-2 px-4 pt-2.5 pb-4 text-xs leading-[1.125rem] text-ink-2 md:px-6">
        {!official && <Hidden text={t("Official storm reports are switched off.")} button={t("Show storm reports")} onShow={() => d.setRadar({ showStormReports: true })} />}
        {!COMMUNITY_ENABLED ? (
          <p>{t("Official reports only: the spotter network isn't available in this app.")}</p>
        ) : archived ? (
          <p>{t("Spotter posts aren't kept for looking back.")}</p>
        ) : (
          !layers.showReports && <Hidden text={t("Spotter posts are switched off.")} button={t("Show spotter posts")} onShow={() => d.setRadar({ showReports: true })} />
        )}
        {nearby.length > SHOWN && <p>{t("The newest {n} of {total}.", { n: SHOWN, total: nearby.length })}</p>}
        {nearby.length > 0 && usOnly && <p>{t("The official reports are from the US side only.")}</p>}
        {nearby.length > 0 && (
          <p>
            {t("Within {distance} of {place}, last {n} hours.", within)}
            {spotters && nearby.some((r) => r.kind === "post") && ` ${t("Spotter posts aren't checked by the National Weather Service.")}`}
          </p>
        )}
      </div>
    </div>
  );
});

function Hidden({ text, button, onShow }: { text: string; button: string; onShow: () => void }) {
  return (
    <p className="flex flex-wrap items-center justify-between gap-2">
      {text}
      <Button size="sm" onClick={onShow}>
        {button}
      </Button>
    </p>
  );
}
