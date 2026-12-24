"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { placeInSentence, warningName } from "@/lib/opening";
import type { CheckedPlace } from "@/lib/real-warnings";
import { actionFor, slabLevel } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { openWarningText } from "../opening/sheet-store";

const NOT_MEANT_MS = 800;

/**
 * A real warning came while somebody practiced, or was there already. In the middle of an exercise it could be taken
 * for a part of it: so this has nothing of the practice's look, and its first words are that it's real.
 */
export function RealNotice({ alert, place, stopped, over = false, onClose }: { alert: WeatherAlert; place: CheckedPlace; /** The newest list doesn't have it any more. */ over?: boolean; /** A practice was going on. */ stopped: boolean; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const setMode = useAppStore((s) => s.setMode);
  const setLocation = useAppStore((s) => s.setLocation);
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const shownAt = useRef(0);
  useEffect(() => {
    const box = dialog.current;
    if (box && !box.open) box.showModal();
    // Its first words, not its button: with large text the button is far below, and the page would start there.
    title.current?.focus({ preventScroll: true });
    box?.scrollTo(0, 0);
    shownAt.current = performance.now();
    return () => box?.close();
  }, []);

  const level = slabLevel(alert);
  const name = placeInSentence(place.name);
  const warning = warningName(alert, t);
  // A tap or an Escape on its way to the practice mustn't close this: its buttons stand where the practice's did.
  const meant = () => performance.now() - shownAt.current > NOT_MEANT_MS;
  const close = () => meant() && onClose();
  const show = () => {
    if (!meant()) return;
    if (!place.selected) setLocation({ name: place.name, lat: place.lat, lon: place.lon, source: "search" });
    setMode("daily");
    openWarningText(alert);
    router.push("/");
    onClose();
  };
  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby="real-title"
      aria-describedby="real-words"
      data-real-warning=""
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className={cn("fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto p-0", level === "red" ? "on-warn" : level === "orange" ? "on-urgent" : "bg-page text-ink")}
    >
      <div className="mx-auto flex min-h-full max-w-xl flex-col justify-center gap-4 px-5 py-8 text-pretty break-words">
        <h1 ref={title} tabIndex={-1} id="real-title" className="outline-none font-sans font-[800]" style={{ fontSize: "min(2.5rem, 11vw)", lineHeight: 1.1 }}>
          {t("This is real")}
        </h1>
        <div id="real-words" className="space-y-3 text-lg leading-snug">
          {stopped && <p className="font-[650]">{t("The practice has stopped.")}</p>}
          <p className="text-xl leading-snug font-[650]">{name ? t("In effect for {place}: {warning}", { place: name, warning }) : t("In effect where you are: {warning}", { warning })}</p>
          {over ? <p className="font-[650]">{t("This one is no longer listed for this place.")}</p> : <p className="text-2xl leading-tight font-bold">{actionFor(alert, t)}</p>}
          {!stopped && <p>{t("You can practice when no warning is in effect for your places.")}</p>}
        </div>
        <button type="button" onClick={show} className={cn("min-h-14 rounded-[var(--radius-control)] px-4 py-2 text-lg font-[650] [--focus-offset:2px] forced-colors:border-2", level ? "bg-warn-ink" : "bg-ink text-surface-1", level === "red" && "text-warn-2", level === "orange" && "text-urgent-2")}>
          {t("Read the warning")}
        </button>
        <button type="button" onClick={close} className="min-h-11 rounded-[var(--radius-control)] border-[1.5px] border-current px-4 py-2 text-base font-[650]">
          {t("Close")}
        </button>
      </div>
    </dialog>
  );
}
