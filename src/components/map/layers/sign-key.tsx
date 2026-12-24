"use client";

import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS } from "@/lib/place-words";
import type { PlaceKind } from "@/lib/places/places";
import { DRAWING, SIGN_KINDS } from "./signs-style";

/** What the signs of places mean, for the map's key: the same drawings, of the kinds that are on the map. */
export function SignKey({ kinds }: { kinds: readonly PlaceKind[] }) {
  const t = useT();
  const shown = SIGN_KINDS.filter((k) => kinds.includes(k));
  if (!shown.length) return null;
  return (
    <div className="border-t border-line pt-3">
      <h4 className="mb-1.5 font-semibold text-ink">{t("Signs on the map when zoomed in")}</h4>
      <ul className="space-y-1.5">
        {shown.map((k) => (
          <li key={k} className="flex items-center gap-2.5">
            <svg viewBox="0 0 24 24" className="mx-1 size-5 shrink-0 text-ink" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {DRAWING[k].map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
            {t(PLACE_KINDS[k].one)}
          </li>
        ))}
      </ul>
    </div>
  );
}
