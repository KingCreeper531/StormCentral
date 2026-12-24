"use client";

import { useAlertsHere } from "@/hooks/queries";
import { preloadPart, usePart } from "@/hooks/use-part";
import type { Forecast } from "@/lib/api/open-meteo";
import { inEffect } from "@/lib/alerts";
import { useT } from "@/lib/i18n/use-t";
import { PartFailed } from "../ui/part-failed";

const load = () => import("./forecast-detail").then((m) => m.default);
/** The words come with the first touch, or when a mouse or the keyboard gets there: before the tap is over. */
const get = () => void preloadPart(load);
export const warm = { onPointerEnter: get, onFocus: get };

/** What an hour or a day looks like as a button; its focus ring inside, or the strip would cut it off. */
export const TAP = "rounded-[var(--radius-control)] [--focus-offset:-2px] aria-expanded:bg-ink/7 forced-colors:aria-expanded:border pointer-fine:hover:bg-ink/4";

const WET = /flood|storm|rain|snow|winter|blizzard|hurricane|tornado/i;
/** Whether an alert for rain, flooding, snow or ice is in effect here: nothing may then say how hard it will be. */
export const useWarned = (now: number) => inEffect(useAlertsHere(), now).some((a) => WET.test(a.event));

/** The tapped hour or day in words. Where that moves the page, the place around it keeps its height while the code loads. */
export function DetailSlot(props: { f: Forecast; now: number; of: "hour" | "day"; i: number; live: HTMLElement | null; stern?: boolean }) {
  const t = useT();
  const warned = useWarned(props.now) || !!props.stern;
  const { Part, failed, gone, retry } = usePart(load);
  return <div className="flex scroll-mb-[calc(var(--tabbar-h)+0.25rem)] flex-col gap-0.5 py-2.5">{Part ? <Part {...props} warned={warned} /> : failed && <PartFailed text={t("This couldn't be loaded. Check your connection.")} gone={gone} onRetry={retry} />}</div>;
}
