"use client";

import { usePart } from "@/hooks/use-part";
import { NAMELESS } from "@/lib/place-name";
import { untilThere } from "@/lib/until-there";
import { useAlertsStore } from "@/store/alerts-store";
import { useAppStore } from "@/store/app-store";

const loadNames = untilThere(() => import("./names-later").then((m) => m.NamesLater));

/** Asks again for the town of a place that was taken without its name (./names-later). Its code comes with the first such place. */
export function NamesWhenMissing() {
  const here = useAppStore((s) => s.location.name === NAMELESS);
  const saved = useAlertsStore((s) => s.places.some((p) => p.name === NAMELESS));
  const { Part: Names } = usePart(loadNames, here || saved);
  return Names ? <Names /> : null;
}
