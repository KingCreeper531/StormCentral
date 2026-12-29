"use client";

import type { OpeningModel } from "@/hooks/use-opening";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { AlertRow, ApproachingRow, OtherAlerts } from "./alert-rows";
import { CheckLine, StormLead, UnknownNote } from "./notes";
import { PAD } from "./parts";
import type { Mapped } from "./rotation-key";
import { StormTracking } from "./tracking-part";
import { WarningsAge } from "./warnings-age";
import { WarningSlab } from "./warning-slab";
import { WorldPart } from "./world-part";

/** A phone on its side: the full slab would take the whole screen. */
export const useShortScreen = () => useMediaQuery("(max-height: 499px)");

const loadNear = () => import("./near-warning").then((m) => m.NearWarning);
const loadSign = () => import("../alerts/on-sign").then((m) => m.OnSign);
const loadWarnLine = () => import("../alerts/warn-line").then((m) => m.WarnLine);

type Size = "full" | "bar" | "auto";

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
  more,
  others,
}: {
  model: OpeningModel;
  /** `auto`: the bar on a phone on its side, else full. */
  size?: Size;
  /** Whether a map on this page draws the dashed arrows. */
  mapped?: Mapped;
  /** `bar` only: what pressing the lead does (the other pages open Radar). */
  onPress?: () => void;
  pressLabel?: string;
  /** Radar on a low screen: a button in the slab for the other alerts, and what it opens in the place of their rows. */
  more?: React.ReactNode;
  others?: React.ReactNode;
}) {
  const short = useShortScreen();
  const bar = size === "bar" || (size === "auto" && short);
  const as = bar ? "bar" : "full";
  const o = m.opening;
  const { Part: Near } = usePart(loadNear, useQuiet());
  // Abroad the country's own come first; under a warning of the NWS's that reaches over the border, right after it.
  const world = o.world && <WorldPart is="first" model={m} bar={bar} />;
  const press = bar ? { onPress, pressLabel } : {};
  return (
    <>
      <WarningsAge model={m} />
      {!o.warning && world}
      {o.warning ? (
        <WarningSlab warning={o.warning} place={m.place} size={as} stale={o.stale} onRetry={m.retry} retrying={m.retrying} more={more} {...press} />
      ) : o.kind === "unknown" ? (
        // Abroad the country's own don't depend on whether the NWS answers.
        <WorldPart is="place" model={m} bar={bar} otherwise={<UnknownNote model={m} size={as} />} />
      ) : o.kind === "storm" ? (
        <StormLead model={m} size={as} mapped={mapped} {...press} />
      ) : null}
      {o.warning && world}
      {others ?? <OtherAlerts opening={o} say={m.say} show={bar ? 1 : 2} inline={bar} {...(!o.warning && o.kind !== "storm" && press)} />}
      {o.storm && o.kind !== "storm" && <ApproachingRow storm={o.storm} />}
      {!bar && Near && <Near model={m} Row={AlertRow} />}
    </>
  );
}

/**
 * The whole opening for a column, in order: what leads, the other alerts, the
 * storm tracking list, and at the foot what is known about warnings.
 *
 * `children` is what the column shows when nothing leads (Daily's large
 * temperature): on a quiet day, while checking, and where the National
 * Weather Service has no say. `m.tone` is the surface it sets.
 */
export function Opening({
  model: m,
  size = "auto",
  mapped = true,
  forecastBelow = false,
  className,
  children,
}: {
  model: OpeningModel;
  size?: Size;
  mapped?: Mapped;
  /** The forecast is on this page too: say it's still up to date when warnings can't be checked and it is. */
  forecastBelow?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const t = useT();
  const o = m.opening;
  const leads = o.warning || o.kind === "unknown" || o.kind === "storm";
  const { Part } = usePart(loadWarnLine);
  const { Part: Sign } = usePart(loadSign);
  return (
    <div className={cn("flex min-h-0 min-w-0 flex-col", m.tone === "sky" ? "on-sky" : "on-frame", className)}>
      <OpeningLead model={m} size={size} mapped={mapped} />
      {!leads && children}
      <StormTracking model={m} mapped={mapped} className={cn("grow", (o.kind === "storm" || o.kind === "unknown") && "border-t border-line")} />
      <div className={cn("mt-auto", PAD)}>
        <CheckLine model={m} sign={Sign && <Sign />} />
        {o.kind === "unknown" && forecastBelow && m.forecastFresh && <p className="border-t border-line pt-[13px] pb-[15px] text-[0.90625rem] leading-5 text-ink-2">{t("The forecast below is still up to date.")}</p>}
        {Part && <Part />}
      </div>
    </div>
  );
}
