"use client";

import { usePastInView } from "@/hooks/use-past-in-view";
import { useT } from "@/lib/i18n/use-t";
import { useAppStore } from "@/store/app-store";
import { crosses, nearestFirst } from "@/lib/past-tornadoes/load";
import { formatters } from "@/lib/weather/units";
import { ratingName, tornadoName, tornadoWords } from "../history/past-tornado-words";
import Link from "../ui/link";
import type { RadarData } from "./use-radar-data";

/** So many are listed; the map has them all. */
const LISTED = 6;
const LINK = "text-left text-[0.8125rem] leading-5 text-accent hover:underline pointer-coarse:min-h-11 inline-flex items-center";

/** The past tornadoes in the map's view, under their switch in Layers: each a way to its page. The nearest to the place first while
 * that is in view (what came near me is what most look for, and the strong ones are thicker on the map); elsewhere the strongest. */
export function PastInView({ data: d }: { data: RadarData }) {
  const t = useT();
  const units = useAppStore((s) => s.units);
  const { list, strong, why } = usePastInView(d.bbox, d.alerts.all);
  const near = !!d.bbox && crosses([d.loc], d.bbox);
  const listed = near ? nearestFirst(list, d.loc) : list.map((n) => ({ ...n, km: null }));
  const said =
    why === "warned" ? t("Put away while a tornado warning is on the map.")
    : why === "far" ? t("Zoom in to see them.")
    : why === "failed" ? t("They couldn't be loaded. Move the map to try again.")
    : why === "loading" ? t("Loading…")
    : strong ? `${list.length ? t.plural(list.length, "One of EF2 or stronger went through this view.", "{n} of EF2 or stronger went through this view.") : t("None of EF2 or stronger went through this view.")} ${t("Zoom in for the weaker ones too.")}`
    : list.length ? t.plural(list.length, "One went through this view.", "{n} went through this view.") : t("None went through this view in the official record.");
  return (
    <>
      <p role="status" className="mt-1.5 text-sm leading-6 text-ink">{said}</p>
      {list.length > 0 && (
        <>
        {list.length > 1 && <p className="label mt-1">{near ? t("Nearest to {place} first", { place: d.placeName }) : t("The strongest first")}</p>}
        <ul className="mt-1 space-y-1">
          {listed.slice(0, LISTED).map(({ tornado: x, file, km }) => {
            const w = tornadoWords(x, t, units);
            return (
              <li key={x.i}>
                <Link href={`/history/tornado?f=${file}&i=${x.i}`} className={LINK}>
                  {[w.date, tornadoName(x, t), ratingName(x, t), km != null && formatters(units).distanceKm(km)].filter(Boolean).join(", ")}
                </Link>
              </li>
            );
          })}
        </ul>
        </>
      )}
    </>
  );
}
