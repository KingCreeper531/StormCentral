"use client";

import type { Geometry } from "geojson";
import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { detail } from "@/lib/detail/flags";
import { about, insideOf, type Inside, type Kind } from "@/lib/detail/places";

const NAMES: [Kind, string, string][] = [
  ["h", "hospital", "hospitals"],
  ["s", "school", "schools"],
  ["n", "nursing home", "nursing homes"],
  ["m", "mobile home park", "mobile home parks"],
  ["a", "public airport", "public airports"],
];

/** Who lives and what is mapped inside a warning. Says nothing at all when that can't be worked out. */
export function MappedHere({ geometry }: { geometry: Geometry | null | undefined }) {
  const t = useT();
  const [got, setGot] = useState<{ of: Geometry; r: Inside | null } | null>(null);
  useEffect(() => {
    if (!geometry || !detail("places")) return;
    let alive = true;
    void insideOf(geometry).then((r) => {
      if (r) (window as unknown as { __inside?: unknown }).__inside = { people: r.people, ms: r.ms, places: r.places.length };
      if (alive) setGot({ of: geometry, r });
    });
    return () => {
      alive = false;
    };
  }, [geometry]);
  const r = got && got.of === geometry ? got.r : null;
  if (!r) return null;
  const n = (k: Kind) => r.places.filter((p) => p.kind === k).length;
  return (
    <div className="mt-3 border-t border-line pt-3">
      <p className="label">{t("In this warning")}</p>
      <p className="mt-0.5 text-lg leading-6 font-medium text-ink tabular">{r.people < 100 ? t("Fewer than 100 people live here") : t("About {n} people live here", { n: about(r.people).toLocaleString(t.locale) })}</p>
      <ul className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] text-ink-2">
        {NAMES.map(([k, one, many]) => (
          <li key={k} className="flex items-baseline gap-1.5">
            <span className="min-w-6 text-right font-semibold text-ink tabular">{n(k) || "–"}</span>
            <span>{t(n(k) === 1 ? one : many)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-xs text-ink-3">{t("People from the 2020 Census. Places from government lists of 2020 to 2025: some may have closed or be missing. Many mobile homes are not in a park.")}</p>
    </div>
  );
}
