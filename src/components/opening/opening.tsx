"use client";

import type { OpeningModel } from "@/hooks/use-opening";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { AlertRow, ApproachingRow, OtherAlerts } from "./alert-rows";
import { StormLead, UnknownNote } from "./notes";
import type { Mapped } from "./rotation-key";
import { WarningsAge } from "./warnings-age";
import { WarningSlab } from "./warning-slab";

/** A phone on its side: the full slab would take the whole screen. */
export const useShortScreen = () => useMediaQuery("(max-height: 499px)");

const loadNear = () => import("./near-warning").then((m) => m.NearWarning);

export type Size = "full" | "bar" | "auto";

/**
 * What leads, alone: the warning's slab, "we can't check warnings", or a
 * storm without a warning, with the place's other alerts as rows under it,
 * and a warned storm heading here that isn't the lead. Nothing on a quiet day
 * (or while checking), except the rows of a watch or an advisory.
 *
 * For a phone's Daily, where the map goes between this and <StormTracking>;
 * <Opening> puts it all in one column.
 */
export function OpeningLead({
  model: m,
  size = "auto",
  mapped = true,
  onPress,
  pressLabel,
}: {
  model: OpeningModel;
  /** `auto`: the bar on a phone on its side, else full. */
  size?: Size;
  /** Whether a map on this page draws the dashed arrows. */
  mapped?: Mapped;
  /** `bar` only: what pressing the lead does (the other pages open Radar). */
  onPress?: () => void;
  pressLabel?: string;
}) {
  const short = useShortScreen();
  const bar = size === "bar" || (size === "auto" && short);
  const as = bar ? "bar" : "full";
  const o = m.opening;
  const { Part: Near } = usePart(loadNear, useQuiet());
  const press = bar ? { onPress, pressLabel } : {};
  return (
    <>
      <WarningsAge model={m} />
      {o.warning ? (
        <WarningSlab warning={o.warning} place={m.place} size={as} stale={o.stale} onRetry={m.retry} retrying={m.retrying} {...press} />
      ) : o.kind === "unknown" ? (
        <UnknownNote model={m} size={as} />
      ) : o.kind === "storm" ? (
        <StormLead model={m} size={as} mapped={mapped} {...press} />
      ) : null}
      <OtherAlerts opening={o} say={m.say} show={bar ? 1 : 2} inline={bar} {...(!o.warning && o.kind !== "storm" && press)} />
      {o.storm && o.kind !== "storm" && <ApproachingRow storm={o.storm} />}
      {!bar && Near && <Near model={m} Row={AlertRow} />}
    </>
  );
}
