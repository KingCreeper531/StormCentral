"use client";

import { useEffect, useRef } from "react";
import { useDialogPart } from "@/hooks/use-dialog-part";
import { useQuiet } from "@/hooks/use-soon";
import { useOpening, type OpeningModel } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { announceNew, type Said } from "@/lib/opening-tracks";
import { useAppStore } from "@/store/app-store";
import { DialogFailed } from "../ui/dialog-failed";
import { closeWarningSheet, useWarningSheet } from "./sheet-store";

/** For the whole visit, so changing pages or places doesn't say the same warning again. */
const said: Said = { ends: {}, levels: {} };
/** Long enough to be read out; then it's gone, so nobody comes across the words a second time. */
const CLEAR_MS = 20_000;

/**
 * Tells screen readers about a new warning to act on, once: not on every
 * refresh, not every minute, and not again for an update that changes
 * nothing. The slab itself is a labelled region, not a live one. That
 * warnings can't be checked is said once too, more quietly.
 */
function Announcer({ model: { opening: o, place, say } }: { model: OpeningModel }) {
  const alarm = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Another place: the last one's warning isn't to be found beside its page, not for a moment.
  const { lat, lon } = place;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (alarm.current) alarm.current.textContent = "";
    },
    [lat, lon],
  );

  useEffect(() => {
    const text = announceNew(o.alerts, said, place, say);
    if (!text) return;
    clearTimeout(timer.current);
    // After the empty region is on the page: text that comes with its region isn't read out.
    timer.current = setTimeout(() => {
      if (alarm.current) alarm.current.textContent = text;
      timer.current = setTimeout(() => {
        if (alarm.current) alarm.current.textContent = "";
      }, CLEAR_MS);
    }, 300);
  }, [o.alerts, place, say]);

  const unknown = o.kind === "unknown" ? o.notice!.title : "";
  useEffect(() => {
    if (status.current) status.current.textContent = unknown;
  }, [unknown]);

  return (
    <>
      <div ref={alarm} role="alert" className="sr-only print:hidden" />
      <div ref={status} role="status" className="sr-only print:hidden" />
    </>
  );
}

const loadSheets = () => import("./warning-sheets").then((m) => m.WarningSheets);

/**
 * The warning sheets. With an alert out for the place their code comes at once, right after the warning itself: the
 * steps are there when somebody taps for them, also when the connection goes next. Without one, once the page is quiet.
 */
function Sheets({ model }: { model: OpeningModel }) {
  const t = useT();
  const open = useWarningSheet((s) => !!s.view);
  const quiet = useQuiet();
  const { Part, failed, retry } = useDialogPart(loadSheets, open, quiet || model.opening.alerts.length > 0);
  if (Part) return <Part model={model} />;
  return failed ? <DialogFailed name={t("What to do now")} onRetry={retry} onClose={closeWarningSheet} /> : null;
}

/** What the opening needs once per window, on every page: the warning sheets, and the voice for screen readers. Lives in the app shell. */
export function OpeningHost() {
  // The full text leaves out its own arrival time where the page has one from radar: then it needs the page's storm
  // tracking (the same answer, nothing more is asked for). Not where someone hid that from Daily.
  const reading = useWarningSheet((s) => s.view?.kind === "read");
  const hidden = useAppStore((s) => s.mode === "daily" && s.dailyLayout.some((x) => x.id === "storms" && x.hidden));
  const model = useOpening({ estimate: reading && !hidden });
  return (
    <>
      <Announcer model={model} />
      <Sheets model={model} />
    </>
  );
}
