"use client";

import { useId } from "react";
import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS, signOf } from "@/lib/place-words";
import type { PlaceKind } from "@/lib/places/places";
import { SHOWN_KINDS } from "@/lib/places/kinds";
import { Toggle } from "../ui/toggle";

/** Which kinds of places get a sign on the map. */
export function SignPicker({ value, blocked, onChange }: { value: readonly PlaceKind[]; blocked?: React.ReactNode; onChange: (kinds: PlaceKind[]) => void }) {
  const t = useT();
  const id = useId();
  // None while there are no lists: a switch that changes nothing is worse than no switch.
  const kinds = SHOWN_KINDS.filter((k) => signOf(k) === k);
  if (!kinds.length) return null;
  return (
    <div role="group" aria-labelledby={id} className="py-2.5">
      <p id={id} className="text-[0.8125rem] font-medium text-ink">
        {t("Signs on the map when zoomed in")}
      </p>
      {kinds.map((k) => (
        <Toggle key={k} label={t(PLACE_KINDS[k].many)} blocked={blocked} checked={value.includes(k)} onChange={(on) => onChange(SHOWN_KINDS.filter((x) => (x === k ? on : value.includes(x))))} />
      ))}
      <p className="label">{t("From public lists: some may have closed or be missing.")}</p>
    </div>
  );
}
