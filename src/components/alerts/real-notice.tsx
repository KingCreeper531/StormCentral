"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { useNow } from "@/hooks/use-now";
import { usePlaceZone } from "@/hooks/use-place-zone";
import { useT } from "@/lib/i18n/use-t";
import { bothAdvice, placeInSentence, untilText, warningName } from "@/lib/opening";
import { zoneOfAlerts } from "@/lib/place-zone";
import type { RealWarning } from "@/lib/real-warnings";
import { actionFor, creditLine, shortInstruction, slabLevel, warningKind } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { openWarningText } from "../opening/sheet-store";

/** Goes to the place a real warning is for and opens its text there. */
function useShowReal(onShown: () => void) {
  const router = useRouter();
  const setMode = useAppStore((s) => s.setMode);
  const setLocation = useAppStore((s) => s.setLocation);
  return ({ alert, place }: RealWarning) => {
    if (!place.selected) setLocation({ name: place.name, lat: place.lat, lon: place.lon, country: place.country, source: "search" });
    setMode("daily");
    openWarningText(alert);
    router.push("/");
    onShown();
  };
}

/** Said before "Read the warning" for a saved place: the whole app goes there. */
function ThenShows({ place }: Pick<RealWarning, "place">) {
  const t = useT();
  return place.selected ? null : <p className="text-base leading-snug">{t("The app then shows {place}.", { place: place.name })}</p>;
}

/**
 * What is said of a real warning: what to do and where to go, in the sentences of the app's red bar: the warning's own when it has
 * usable ones, with who says so, else the app's reviewed advice for its kind; and with a tornado and a flash flood warning at once the app's joint ones. A kind without any leads with its name and until when.
 */
function useWords({ alert, place, others = [] }: RealWarning) {
  const t = useT();
  const now = useNow(60_000);
  const here = usePlaceZone();
  const name = placeInSentence(place.name);
  const until = untilText(alert, { t, now, timeZone: zoneOfAlerts([alert], place) ?? (place.selected ? here : null) });
  const warning = [warningName(alert, t), until].filter(Boolean).join(" ");
  const kind = warningKind(alert);
  if (kind === "other" && !slabLevel(alert)) return { lead: warning, where: null, about: name ? t("In effect for {place}", { place: name }) : t("In effect where you are") };
  return {
    lead: actionFor(alert, t, others),
    where: bothAdvice(alert, others, t)?.text ?? creditLine(shortInstruction(alert, t, others), t),
    about: name ? t("In effect for {place}: {warning}", { place: name, warning }) : t("In effect where you are: {warning}", { warning }),
  };
}

/** On the screen before a practice starts: real warnings that run for days, by name and said to be real, since all around them isn't, and saved places nobody checks. */
export function RealBeside({ warnings, unchecked, onShown }: { warnings: readonly RealWarning[]; unchecked: readonly string[]; onShown: () => void }) {
  const t = useT();
  const show = useShowReal(onShown);
  return (
    <>
      {warnings.length > 0 && (
        <section data-real-beside="" className="mt-5 rounded-[var(--radius-control)] border-2 border-ink bg-surface-1 px-3 py-2">
          <h3 className="font-[650]">{t("This is real, and in effect now")}</h3>
          <ul>
            {warnings.map((w) => {
              const name = placeInSentence(w.place.name);
              return (
                <li key={`${w.place.lat} ${w.place.lon} ${w.alert.id}`}>
                  <button type="button" onClick={() => show(w)} className="min-h-11 py-1 text-left underline underline-offset-2">
                    {name ? t("{warning} for {place}", { warning: warningName(w.alert, t), place: name }) : warningName(w.alert, t)}
                  </button>
                  <ThenShows place={w.place} />
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {unchecked.length > 0 && <p className="mt-4 text-sm text-ink-2">{t("Not checked, because it is outside the United States: {places}", { places: unchecked.join("; ") })}</p>}
    </>
  );
}

const colors = (alert: RealWarning["alert"]) => {
  const level = slabLevel(alert);
  return {
    surface: level === "red" ? "on-warn" : level === "orange" ? "on-urgent" : "bg-page text-ink",
    button: cn("min-h-14 rounded-[var(--radius-control)] px-4 py-2 text-lg font-[650] [--focus-offset:2px] forced-colors:border-2", level ? "bg-warn-ink" : "bg-ink text-surface-1", level === "red" && "text-warn-2", level === "orange" && "text-urgent-2"),
  };
};

/** The page still says it after the warning's screen was closed, for as long as it's in effect. */
export function RealBar({ real, onShown }: { real: RealWarning; onShown: () => void }) {
  const t = useT();
  const show = useShowReal(onShown);
  const { lead, where, about } = useWords(real);
  const { surface, button } = colors(real.alert);
  return (
    <section data-real-bar="" aria-label={t("This is real, and in effect now")} className={cn("mt-4 space-y-2 rounded-[var(--radius-panel)] border-2 border-current p-4 text-base leading-snug text-pretty break-words", surface)}>
      <p className="font-[650]">{about}</p>
      <p className="text-xl leading-tight font-bold">{lead}</p>
      {where && <p>{where}</p>}
      <ThenShows place={real.place} />
      <button type="button" onClick={() => show(real)} className={cn(button, "min-h-11 text-base")}>
        {t("Read the warning")}
      </button>
    </section>
  );
}

/** A tap or an Escape that was on its way to the practice: this screen's buttons stand where the practice's did. */
const NOT_MEANT_MS = 800;

/**
 * A real warning came while somebody practiced, or was there already. In the middle of an exercise it could be taken
 * for a part of it: so this has nothing of the practice's look, and its first words are that it's real.
 */
export function RealNotice({ real, stopped, over, onShown, onClose }: { real: RealWarning; /** A practice was going on. */ stopped: boolean; /** The place's newest list doesn't have it any more. */ over: boolean; onShown: () => void; onClose: () => void }) {
  const t = useT();
  const show = useShowReal(onShown);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shownAt = useRef(Infinity);
  useEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal();
    // Its first words, not its button: with large text the button is far below, and the page would start there.
    title.current?.focus({ preventScroll: true });
    box?.scrollTo(0, 0);
    shownAt.current = performance.now();
    return () => box?.close();
  }, []);
  const ifMeant = (act: () => void) => () => {
    if (performance.now() - shownAt.current > NOT_MEANT_MS) act();
  };

  const { lead, where, about } = useWords(real);
  const { surface, button } = colors(real.alert);
  const name = placeInSentence(real.place.name);
  const warning = warningName(real.alert, t);
  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby="real-title"
      aria-describedby="real-words"
      data-real-warning=""
      onCancel={(e) => {
        e.preventDefault();
        ifMeant(onClose)();
      }}
      className={cn("fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto p-0", over ? "bg-page text-ink" : surface)}
    >
      <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-4 px-5 py-8 text-pretty break-words">
        <h1 ref={title} tabIndex={-1} id="real-title" className="outline-none font-sans font-[800]" style={{ fontSize: "min(2.5rem, 11vw)", lineHeight: 1.1 }}>
          {over ? t("This was real") : t("This is real")}
        </h1>
        <div id="real-words" aria-live="polite" className="space-y-3 text-lg leading-snug">
          {stopped && <p className="font-[650]">{t("The practice has stopped.")}</p>}
          {over ? (
            <>
              <p className="text-xl leading-snug font-[650]">{name ? t("{warning} for {place}", { warning, place: name }) : warning}</p>
              <p>{t("This one is no longer listed for this place.")}</p>
            </>
          ) : (
            <>
              <p className="text-xl leading-snug font-[650]">{about}</p>
              <p className="text-2xl leading-tight font-bold">{lead}</p>
              {where && <p>{where}</p>}
              {!stopped && <p>{t("You can practice when this is over.")}</p>}
              <ThenShows place={real.place} />
            </>
          )}
        </div>
        {!over && (
          <button type="button" onClick={ifMeant(() => show(real))} className={button}>
            {t("Read the warning")}
          </button>
        )}
        <button type="button" onClick={ifMeant(onClose)} className="min-h-11 rounded-[var(--radius-control)] border-[1.5px] border-current px-4 py-2 text-base font-[650]">
          {t("Close")}
        </button>
      </div>
    </dialog>
  );
}
