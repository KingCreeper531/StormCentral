"use client";

import { useT } from "@/lib/i18n/use-t";
import { PLACE_KINDS } from "@/lib/place-words";
import { SHOWN_KINDS, type PlaceKind } from "@/lib/places/places";
import { Toggle } from "../ui/misc";

/** Which kinds of places get a sign on the map. */
export function SignPicker({ value, blocked, onChange }: { value: readonly PlaceKind[]; blocked?: React.ReactNode; onChange: (kinds: PlaceKind[]) => void }) {
  const t = useT();
  const kinds = SHOWN_KINDS.filter((k): k is keyof typeof PLACE_KINDS => k in PLACE_KINDS);
  return (
    <div className="pb-2.5">
      {kinds.map((k) => (
        <Toggle key={k} label={t(PLACE_KINDS[k].many)} blocked={blocked} checked={value.includes(k)} onChange={(on) => onChange(SHOWN_KINDS.filter((x) => (x === k ? on : value.includes(x))))} />
      ))}
      <p className="label">{t("Signs from public lists, when you zoom in. Some may have closed or be missing.")}</p>
    </div>
  );
}
