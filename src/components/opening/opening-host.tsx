"use client";

import { useEffect, useRef } from "react";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { announceLonger, announceNew, type Said } from "@/lib/opening-tracks";
import { whenSeen } from "@/lib/when-seen";
import { useAppStore } from "@/store/app-store";
import { useWarningSheet } from "./sheet-store";
import { WarningSheets } from "./warning-sheets";

/** For the whole visit, so changing pages or places doesn't say the same warning again. */
const said: Said = { ends: {}, levels: {} };
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 20_000;

/**
 * Tells screen readers about a new warning to act on, once: not on every
 * refresh, not every minute, and not again for an update that changes
 * nothing. That it lasts longer is said once, without the alarm. The slab itself is a labelled region, not a live one. That
 * warnings can't be checked is said once too, more quietly.
 */
export function Announcer({ model: { opening: o, place, say }, redOnly = false, unchecked = !redOnly, age = null }: { model: OpeningModel; /** For a page that shows nothing but red warnings: it says nothing of the others. */ redOnly?: boolean; /** Whether it says that warnings can't be checked. */ unchecked?: boolean; /** How old they are, where the page itself doesn't say that aloud. */ age?: string | null }) {
  const quiet = !!o.example || (redOnly && o.warning?.level !== "red");
  const alarm = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  /** What's no alarm, and goes again too: that a warning lasts longer. */
  const calm = useRef<HTMLDivElement>(null);
  /** Takes the words away again. */
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Another place: the last one's warning isn't to be found beside its page, not for a moment.
  const { lat, lon } = place;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      for (const region of [alarm, calm]) if (region.current) region.current.textContent = "";
    },
    [lat, lon],
  );

  useEffect(() => {
    if (quiet) return;
    // After the empty region is on the page: text that comes with its region isn't read out. Only then does it count as
    // said: when the place changes in between (the saved one is read a moment after the page starts), it's said there.
    // And only in front of somebody: a tab opened in the background would say it to nobody.
    return whenSeen(() => {
      const [text, longer] = [announceNew(o.alerts, said, place, say), announceLonger(o.alerts, said, place, say)];
      if (!(text || longer) || !alarm.current || !calm.current) return;
      clearTimeout(timer.current);
      if (text) alarm.current.textContent = text;
      if (longer) calm.current.textContent = longer;
      timer.current = setTimeout(() => {
        for (const region of [alarm, calm]) if (region.current) region.current.textContent = "";
      }, CLEAR_MS);
    }, 300);
  }, [o.alerts, quiet, place, say]);

  // Over, or not known any more: nobody comes across its words then.
  const leads = o.warning != null;
  useEffect(() => {
    if (leads) return;
    clearTimeout(timer.current);
    for (const region of [alarm, calm]) if (region.current) region.current.textContent = "";
  }, [leads]);

  // Also when only some of them could be loaded: what's missing can't be heard from a list without it.
  const unknown = !unchecked ? "" : o.kind === "unknown" ? o.notice!.title : !redOnly && o.notice?.about === "partial" ? `${o.notice.title}. ${o.notice.detail}` : (age ?? "");
  useEffect(() => {
    if (status.current) status.current.textContent = unknown;
  }, [unknown]);

  return (
    <>
      <div ref={alarm} role="alert" className="sr-only print:hidden" />
      <div ref={status} role="status" className="sr-only print:hidden" />
      <div ref={calm} role="status" className="sr-only print:hidden" />
    </>
  );
}

const loadInView = () => import("../shell/warning-in-view").then((m) => m.WarningInView);

/** What the opening needs once per window, on every page: the warning sheets, and the voice for screen readers. Lives in the app shell. */
export function OpeningHost() {
  // The full text leaves out its own arrival time where the page has one from radar: then it needs the page's storm
  // tracking (the same answer, nothing more is asked for). Not where someone hid that from Daily.
  const reading = useWarningSheet((s) => s.view?.kind === "read");
  const hidden = useAppStore((s) => s.mode === "daily" && s.dailyLayout.some((x) => x.id === "storms" && x.hidden));
  const model = useOpening({ estimate: reading && !hidden });
  // Professional has a bar of its own (pro/professional-page), which brings it along.
  const pro = useAppStore((s) => s.mode === "professional");
  const { Part: InView } = usePart(loadInView, useQuiet() || model.opening.warning != null);
  return (
    <>
      <Announcer model={model} />
      <WarningSheets model={model} />
      {InView && !pro && <InView model={model} />}
    </>
  );
}
