"use client";

import { X } from "lucide-react";
import { useFormat } from "@/hooks/use-format";
import { compassWord } from "@/lib/alerting/extras";
import { bearingDeg, haversineKm } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { placeInSentence } from "@/lib/opening";
import { PLACE_KINDS, placeTitle, signOf } from "@/lib/place-words";
import { LIST_YEARS, type StormPlace } from "@/lib/places/places";
import { cn } from "@/lib/utils";
import { atSide } from "@/lib/weather/say-time";
import { useAppStore } from "@/store/app-store";
import { IconButton } from "../ui/button";
import { PlaceCreditsButton } from "./place-credits";

/** A hospital, airport, school, home or park picked on the map: what it is, how far away, and how old the list is that has it. */
export function PlaceDetail({ place: p, hideTitle = false, onClose, className }: { place: StormPlace; hideTitle?: boolean; onClose?: () => void; className?: string }) {
  const t = useT();
  const fmt = useFormat();
  const loc = useAppStore((s) => s.location);
  const vars = { distance: fmt.distanceKm(haversineKm(loc, p)), side: atSide(t(compassWord(bearingDeg(loc, p))), t) };
  const near = placeInSentence(loc.name);
  const what = p.name ? `${t(PLACE_KINDS[p.kind].one)} · ` : "";
  const sub = `${what}${near ? t("{distance} {side} of {place}", { ...vars, place: near }) : t("{distance} {side} of your place", vars)}`;
  return (
    <div className={cn("min-w-0 space-y-3", className)}>
      {hideTitle ? (
        <p className="text-xs text-ink-3 tabular">{sub}</p>
      ) : (
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="text-base leading-6 font-semibold break-words text-ink">{placeTitle(p, t)}</h3>
            <p className="text-xs text-ink-3 tabular">{sub}</p>
          </div>
          {onClose && (
            <IconButton label={t("Close place")} size="sm" onClick={onClose} className="-mt-1 -mr-2">
              <X className="size-4" aria-hidden />
            </IconButton>
          )}
        </div>
      )}
      <p className="text-[0.8125rem] leading-5 text-ink-2">
        {p.kind === "emergencyHospital" && `${t("Emergency room, no beds for staying.")} `}
        {signOf(p.kind) === "hospital"
          ? t("From Medicare's list of {year}. Call 911 in an emergency.", { year: LIST_YEARS[p.kind] || LIST_YEARS.hospital })
          : t("From a public list of {year}. It may have closed or moved since.", { year: LIST_YEARS[p.kind] })}
        {p.kind === "mobileHomes" && ` ${t("Some on it were seen only on aerial pictures.")}`}
      </p>
      <PlaceCreditsButton className="text-xs" />
    </div>
  );
}
