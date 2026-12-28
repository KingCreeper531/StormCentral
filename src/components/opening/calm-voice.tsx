"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef } from "react";
import { hazardsOf, useLocalAlerts } from "@/hooks/queries";
import type { OpeningModel } from "@/hooks/use-opening";
import type { HazardsResponse } from "@/lib/feeds/hazards";
import { announceLonger, announceOver, type Held, type Lists, type ListState } from "@/lib/calm-words";
import { trueTime } from "@/lib/feeds/true-time";
import type { Said } from "@/lib/opening-tracks";
import { knownAt } from "@/lib/warnings-age";
import { whenSeen } from "@/lib/when-seen";

/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 20_000;
/** After the alarm (./opening-host, 300 ms), which says the end itself. */
const AFTER_MS = 400;

/** Another country's list, as the page has it: it asks for nothing itself. */
function useAbroad(source: "eccc" | "dwd"): ListState {
  const { data, dataUpdatedAt } = useQuery<HazardsResponse>({ ...hazardsOf(source), enabled: false });
  return { at: trueTime(data?.kept?.[source] ?? dataUpdatedAt), whole: !!data && !data.failed.length && !data.unsure && !data.part && data.kept?.[source] == null };
}

/** The lists a warning can come from. The US one is the place's own: the country's has no zones, and another spot's isn't about here. */
function useLists(): Lists {
  const local = useLocalAlerts();
  const { covered, partial, elsewhere, unread } = local.data ?? {};
  const at = local.data ? trueTime(knownAt(local)) : 0;
  const whole = !!local.data && covered !== false && !partial && !elsewhere && !unread;
  const [eccc, dwd] = [useAbroad("eccc"), useAbroad("dwd")];
  return useMemo(
    () => ({ nws: { at, whole }, eccc: { at: eccc.at, whole: eccc.whole }, dwd: { at: dwd.at, whole: dwd.whole } }),
    [at, whole, eccc.at, eccc.whole, dwd.at, dwd.whole],
  );
}

/**
 * Tells a screen reader, without the alarm, that a warning lasts longer and that it's over: the slab only changes or
 * goes. Loads after the page: neither happens in its first seconds, and the warning itself never waits for it.
 */
export function CalmVoice({ model: { opening: o, place, say }, said, redOnly }: { model: OpeningModel; said: Said; /** For a page that shows nothing but red warnings. */ redOnly: boolean }) {
  const region = useRef<HTMLDivElement>(null);
  const held = useRef<Held>(new Map());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const { lat, lon } = place;
  // Another place: that the last one's isn't in effect here says nothing.
  useEffect(
    () => () => {
      held.current.clear();
      clearTimeout(timer.current);
      if (region.current) region.current.textContent = "";
    },
    [lat, lon],
  );
  const lists = useLists();
  const beside = o.notice?.about === "beside" ? o.notice.title : null;
  const quiet = !!o.example || (redOnly && o.warning?.level !== "red");
  useEffect(
    () =>
      whenSeen(() => {
        const text = [quiet ? null : announceLonger(o.alerts, said, place, say), o.example ? null : announceOver(o.alerts, lists, held.current, said, place, say, { red: redOnly, beside })].filter(Boolean).join(" ");
        if (!text || !region.current) return;
        region.current.textContent = text;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => region.current && (region.current.textContent = ""), CLEAR_MS);
      }, AFTER_MS),
    [o.alerts, o.example, lists, beside, quiet, place, say, said, redOnly],
  );
  return <div ref={region} role="status" className="sr-only print:hidden" />;
}
