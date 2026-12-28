"use client";

import { useEffect } from "react";
import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { useT } from "@/lib/i18n/use-t";
import { mainTracks, saidByLead } from "@/lib/opening-tracks";
import { askAgain } from "@/lib/until-there";
import { cn } from "@/lib/utils";
import { Skeleton } from "../ui/misc";
import { PAD } from "./parts";
import type { StormTracking as Whole } from "./storm-tracking";

export const loadTracking = () => import("./storm-tracking").then((m) => m.StormTracking);

/**
 * <StormTracking>, whose code comes once there's a storm to list, or when the page is quiet. Until it's here, and when it
 * can't be had, the same storms stand in its place in plain words: that one can be here any minute, when each gets here
 * what it is and what to do, and that it's our estimate.
 */
export function StormTracking(props: React.ComponentProps<typeof Whole>) {
  const t = useT();
  const { model: m, size = "column", glance, className } = props;
  const said = saidByLead(m.opening, m.tracks);
  const waiting = m.trackStatus === "loading" && !!m.opening.warning;
  const shown = !!m.trackNote || (!said && (m.tracks.length > 0 || waiting));
  const { Part, failed, gone, retry } = usePart(loadTracking, useQuiet() || shown);
  useEffect(() => {
    if (failed && !gone) return askAgain(retry, true);
  }, [failed, gone, retry]);
  if (!shown) return null;
  if (Part) return <Part {...props} />;
  const small = size !== "column";
  return (
    <section aria-label={t("Storm tracking, our estimate")} className={cn("space-y-1 text-[0.9375rem] leading-[1.3125rem]", small ? "px-4 py-[9px]" : cn("pt-3 pb-2.5", PAD), className)}>
      {[said ? null : m.soon, m.trackNote].map((words) => words && <p key={words} className="font-semibold">{words}</p>)}
      {!said &&
        mainTracks(m.tracks, glance ? 1 : small ? 2 : undefined).map((l) => (
          <p key={l.id}>
            <b className="text-est">{l.time}</b> {l.plain.head}. {!l.asRain && l.plain.risk} {l.plain.act}
          </p>
        ))}
      {waiting && !m.tracks.length && !m.trackNote && <Skeleton className="h-12 w-44" />}
      <p className="text-[0.8125rem] leading-[1.0625rem] text-ink-2">{t(said || !m.tracks.length ? "Follow official warnings." : "Our estimate. Follow official warnings.")}</p>
    </section>
  );
}
