"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useKeptPart } from "@/hooks/use-kept-part";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import { usePart } from "@/hooks/use-part";
import { useQuiet } from "@/hooks/use-soon";
import { useWarned } from "@/hooks/use-warned";
import { announceNew, type Said } from "@/lib/opening-tracks";
import { whenSeen } from "@/lib/when-seen";
import { useAppStore } from "@/store/app-store";
import { useWarningSheet } from "./sheet-store";
import { WarningSheets } from "./warning-sheets";

/** For the whole visit, so changing pages or places doesn't say the same warning again. */
const said: Said = { ends: {}, levels: {} };
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 20_000;

const loadCalm = () => import("./calm-voice").then((m) => m.CalmVoice);

/**
 * Tells screen readers about a new warning to act on, once: not on every
 * refresh, not every minute, and not again for an update that changes
 * nothing. The slab itself is a labelled region, not a live one. That
 * warnings can't be checked is said once too, more quietly, and so is that one
 * lasts longer or is over (./calm-voice).
 */
export function Announcer({ model, unchecked = true, age = null }: { model: OpeningModel; /** Whether it says that warnings can't be checked. */ unchecked?: boolean; /** How old they are, where the page itself doesn't say that aloud. */ age?: string | null }) {
  const { opening: o, place, say } = model;
  const quiet = !!o.example;
  const alarm = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const { Part: Calm } = usePart(loadCalm, useQuiet());
  /** Takes the words away again. */
  const hush = useRef(() => {});

  // Another place: the last one's warning isn't to be found beside its page, not for a moment.
  const { lat, lon } = place;
  useEffect(() => () => hush.current(), [lat, lon]);

  useEffect(() => {
    if (quiet) return;
    // After the empty region is on the page: text that comes with its region isn't read out. Only then does it count as
    // said: when the place changes in between (the saved one is read a moment after the page starts), it's said there.
    // And only in front of somebody: a tab opened in the background would say it to nobody.
    return whenSeen(() => {
      const text = announceNew(o.alerts, said, place, say);
      const own = alarm.current;
      if (!text || !own) return;
      hush.current();
      // An open dialog hides the rest of the page from a screen reader, and the alarm with it: there it's a region like
      // it in the dialog, but not one that is closing. Not in the practice, where a real warning would pass for a part of
      // it, nor in RealNotice, which takes the practice's place and says all of it itself.
      const dialog = [...document.querySelectorAll("dialog[open],[aria-modal=true]:not([data-leaving] *)")].at(-1);
      const lent = dialog && !dialog.matches("[data-practice],[data-real-warning]") ? dialog.appendChild(own.cloneNode() as HTMLElement) : null;
      // (The dialog may be closed by then.)
      const tell = () => void ((lent?.isConnected ? lent : own).textContent = text);
      const timers = [setTimeout(() => hush.current(), CLEAR_MS), lent && setTimeout(tell, 150)];
      if (!lent) tell();
      hush.current = () => {
        for (const timer of timers) clearTimeout(timer!);
        lent?.remove();
        own.textContent = "";
      };
    }, 300);
  }, [o.alerts, quiet, place, say]);

  // Over, or not known any more: nobody comes across its words then.
  const leads = o.warning != null;
  useEffect(() => {
    if (!leads) hush.current();
  }, [leads]);

  // Also when only some of them could be loaded: what's missing can't be heard from a list without it.
  const unknown = !unchecked ? "" : o.kind === "unknown" ? o.notice!.title : o.notice?.about === "partial" ? `${o.notice.title}. ${o.notice.detail}` : (age ?? "");
  useEffect(() => {
    if (status.current) status.current.textContent = unknown;
  }, [unknown]);

  return (
    <>
      <div ref={alarm} role="alert" className="sr-only print:hidden" />
      <div ref={status} role="status" className="sr-only print:hidden" />
      {Calm && <Calm model={model} said={said} />}
    </>
  );
}

const loadInView = () => import("../shell/warning-in-view").then((m) => m.WarningInView);
const loadAhead = () => import("../shell/abroad-ahead").then((m) => m.AbroadAhead);

/** What the opening needs once per window, on every page: the warning sheets, and the voice for screen readers. Lives in the app shell. */
export function OpeningHost() {
  // The full text leaves out its own arrival time where the page has one from radar: then it needs the page's storm
  // tracking (the same answer, nothing more is asked for). Not where someone hid that from Daily.
  const reading = useWarningSheet((s) => s.view?.kind === "read");
  const hidden = useAppStore((s) => s.mode === "daily" && s.dailyLayout.some((x) => x.id === "storms" && x.hidden));
  const model = useOpening({ estimate: reading && !hidden });
  // Professional has a bar of its own (pro/professional-page), which brings it along.
  const pro = useAppStore((s) => s.mode === "professional");
  useWarned(model);
  // One from abroad that leads can't wait for the page to be quiet either.
  const [led, setLed] = useState(false);
  const leads = useCallback(() => setLed(true), []);
  const { Part: Ahead } = useKeptPart(loadAhead, model.opening.world || model.opening.kind === "unknown", true);
  const now = led || model.opening.warning != null;
  const { Part: InView } = useKeptPart(loadInView, useQuiet() || now, now);
  return (
    <>
      <Announcer model={model} />
      <WarningSheets model={model} />
      {Ahead && !led && <Ahead model={model} onLeads={leads} />}
      {InView && !pro && <InView model={model} />}
    </>
  );
}
