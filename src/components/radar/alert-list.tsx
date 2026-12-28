"use client";

import { CircleAlert } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import { alertMeaning } from "@/lib/alert-meaning";
import { whenLine } from "@/lib/alert-when";
import type { NearAlert } from "@/lib/abroad";
import { isOrder, lacksOutline, tagLabel } from "@/lib/alerts";
import type { Where } from "@/lib/first-place";
import type { WeatherAlert } from "@/lib/api/types";
import type { PlaceZone } from "@/lib/clock";
import { isExample } from "@/lib/first-visit";
import { useRivers, withRiver } from "@/lib/flood-part";
import { alertName, tagsBeside } from "@/lib/i18n/alert-name";
import { useT } from "@/lib/i18n/use-t";
import { orderLine } from "@/lib/map-mark-colors";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { EmptyState } from "../ui/empty-state";
import { sentenceCase } from "./radar-legend";

/** A warning in the list of those nearby. */
export type RankedAlert = NearAlert;

/** Hazard colour as the 8 px square swatch (the one hazard-colour encoding in lists, peek and details). An order's (`event`) has the edge its outline has on the map. */
export function HazardSwatch({ color, event, className }: { color: string; event?: string; className?: string }) {
  const edge = event && isOrder(event) ? orderLine(color) : null;
  return <span aria-hidden className={cn("size-2 shrink-0 rounded-[2px]", className)} style={{ background: color, ...(edge && { boxShadow: `0 0 0 2px ${edge.line}, 0 0 0 3px ${edge.casing}` }) }} />;
}

/**
 * NWS impact tag as a small outlined chip. NWS sends tags in capitals
 * ("TORNADO EMERGENCY"); they are shown in sentence case, and "PDS", which hardly anybody knows, in full.
 * Life-threatening emergencies get an icon rather than relying on caps.
 * Pass the English label (`tagLabel(tag)`): it is translated here.
 */
export function AlertTag({ children }: { children: React.ReactNode }) {
  const t = useT();
  const raw = typeof children === "string" ? children : null;
  const emergency = !!raw && /EMERGENCY/i.test(raw);
  return (
    <span className="inline-flex min-w-0 items-center gap-1 rounded-[4px] border border-line px-1.5 py-px text-[0.6875rem] leading-4 font-medium text-ink-2">
      {emergency && <CircleAlert className="size-3 text-nogo" aria-hidden />}
      {raw === "PDS" ? t("Particularly dangerous situation.").slice(0, -1) : raw ? sentenceCase(t(raw)) : children}
    </span>
  );
}

/** Dense warning rows: hazard swatch, event, tags, area, distance and expiry. */
export function AlertList({
  items,
  selectedId,
  onSelect,
  now,
  timeZone,
  emptyTitle,
  where,
}: {
  items: RankedAlert[];
  selectedId: string | null;
  onSelect: (a: WeatherAlert) => void;
  now: number;
  /** The selected location's zone; times use the device's when omitted, and name it when null (not known yet). */
  timeZone: PlaceZone;
  emptyTitle: string;
  where: Where;
}) {
  const fmt = useFormat();
  const t = useT();
  const example = useAppStore((s) => (isExample(s.location) ? s.location.name : null));
  useRivers(items.map((x) => x.alert));
  if (!items.length) return <EmptyState title={emptyTitle} />;
  return (
    <ul className="divide-y divide-line">
      {items.map(({ alert: a, distanceKm, inside }) => {
        const selected = selectedId === a.id;
        const meaning = alertMeaning(a, now, t);
        return (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => onSelect(a)}
              aria-current={selected ? "true" : undefined}
              className={cn(
                "flex w-full gap-2.5 border-l-2 py-2.5 pr-4 pl-3.5 text-left transition-colors",
                selected ? "border-accent bg-surface-2" : "border-transparent hover:bg-surface-2",
              )}
            >
              <HazardSwatch color={a.color} event={a.event} className="mt-1.5" />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                  <span className="min-w-0 text-[0.8125rem] leading-5 font-semibold text-ink">{withRiver(alertName(t.lang, a), a, t)}</span>
                  {tagsBeside(a).slice(0, 2).map((tag) => (
                    <AlertTag key={tag}>{tagLabel(tag)}</AlertTag>
                  ))}
                </span>
                {meaning && <span className="block text-xs leading-[1.125rem] text-ink-2">{meaning}</span>}
                <span className="mt-0.5 block truncate text-xs text-ink-3">{where(a)[0]}</span>
                {lacksOutline(a) && <span className="mt-0.5 block text-xs text-ink-2">{t("no outline")}</span>}
                <span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 text-xs tabular">
                  <span className={inside ? "font-medium text-ink-2" : "text-ink-3"}>{inside ? (lacksOutline(a) && !example ? t("For your county") : example ? t("Over {place}", { place: example }) : t("Over your location")) : t("{distance} away", { distance: fmt.distanceKm(distanceKm) })}</span>
                  <span className="min-w-0 text-ink-3">{whenLine(a, timeZone, now, t)}</span>
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
