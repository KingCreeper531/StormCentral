"use client";

import { ArrowLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import { useDialogPart } from "@/hooks/use-dialog-part";
import type { OpeningModel } from "@/hooks/use-opening";
import { useQuiet } from "@/hooks/use-soon";
import { withoutCodes } from "@/lib/alert-text";
import { inEffect } from "@/lib/alerts";
import type { WeatherAlert } from "@/lib/api/types";
import { useT } from "@/lib/i18n/use-t";
import { isAnswered, untilText, warningName, whatToDo } from "@/lib/opening";
import { hasTrackedTime } from "@/lib/opening-tracks";
import { agencyOf, creditLine, inEnglish, langOf, wordsOf } from "@/lib/warning-advice";
import { oneStop } from "@/lib/weather/say-time";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../ui/button";
import { Fade } from "../ui/fade";
import { fitWords } from "./parts";
import { closeWarningSheet, openWarningText, openWhatToDo, useWarningSheet } from "./sheet-store";

const never = () => () => {};

/** The page behind a sheet doesn't scroll, and doesn't jump sideways when its scrollbar goes. */
function useScrollLock(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const { style, clientWidth } = document.documentElement;
    const before = [style.overflow, style.scrollbarGutter] as const;
    if (window.innerWidth > clientWidth) style.scrollbarGutter = "stable";
    style.overflow = "hidden";
    return () => {
      [style.overflow, style.scrollbarGutter] = before;
    };
  }, [on]);
}

/** The newest message of the same warning: updates have ids of their own and name the ones before. */
const latest = (a: WeatherAlert, alerts: readonly WeatherAlert[]) => alerts.find((x) => x.id === a.id) ?? alerts.find((x) => x.references?.includes(a.id)) ?? a;

const outline = "h-auto min-h-11 w-full border-line bg-transparent py-2 text-[0.9375rem] font-[650] whitespace-normal";

/**
 * Where there's height for it (36 rem of screen), the title and the buttons
 * stay put and the text between them scrolls. On a phone on its side or with
 * large text they'd leave the text no room: there the whole sheet scrolls.
 */
const BOX_ROOMY = "[@container_(min-height:36rem)]:overflow-hidden";
const BODY_ROOMY = "[@container_(min-height:36rem)]:min-h-0 [@container_(min-height:36rem)]:flex-1 [@container_(min-height:36rem)]:shrink [@container_(min-height:36rem)]:overflow-y-auto";

/** "What to do": the steps, whose words they are, when it ends, and the other warnings to act on now. */
function WhatToDoBody({ alert, model: m }: { alert: WeatherAlert; model: OpeningModel }) {
  const t = useT();
  const w = whatToDo(alert, m.opening.alerts, m.say);
  // What the slab leaves out with two dangers at once.
  const lead = m.opening.warning?.alert.id === alert.id && m.opening.warning;
  const lang = langOf(alert, t);
  const english = inEnglish(alert, t) && <p className="mt-1 text-[0.8125rem] leading-[1.125rem] text-ink-2">{t("In English:")}</p>;
  const credited = w.steps.some((s) => s.credit);
  return (
    <>
      {w.both && <p className="border-t border-line pt-[11px] pb-3 text-[0.9375rem] leading-[1.3125rem] font-semibold">{[lead && [lead.inside, lead.threat], w.both.line].flat().filter(Boolean).join(" ")}</p>}
      <ol>
        {w.steps.map((s) => (
          <li key={s.title} className="border-t border-line pt-[11px] pb-3 text-[0.9375rem] leading-[1.3125rem] text-pretty">
            <b className="block text-base leading-[1.3125rem] font-[650]">{s.title}</b>
            {creditLine(s, t)}
          </li>
        ))}
      </ol>
      {w.ends && <p className="border-t border-line pt-[11px] pb-3 text-[0.9375rem] leading-[1.3125rem]">{w.ends}</p>}
      {w.ours && <p className="pb-3 text-[0.8125rem] leading-[1.125rem] text-pretty text-ink-2">{w.ourNote}</p>}
      {w.both?.texts.map((x) => (
        <section key={x.name} className="border-t border-line pt-[11px] pb-3">
          <h3 className="text-[0.8125rem] leading-[1.125rem] font-semibold text-ink-2">{wordsOf(x.agency, t, x.name)}</h3>
          {english}
          <div lang={lang} className="mt-1 space-y-2 text-[0.9375rem] leading-[1.3125rem] text-pretty">
            {x.official.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </section>
      ))}
      {/* None of the agency's own words could be sorted into steps (they're in its language, or unlike any other): all of them, as they are. */}
      {!w.both && !credited && w.official.length > 0 && (
        <section className="border-t border-line pt-[11px] pb-3">
          <h3 className="text-[0.8125rem] leading-[1.125rem] font-semibold text-ink-2">{wordsOf(w.agency, t)}</h3>
          {english}
          <div lang={lang} className="mt-1 space-y-2 text-[0.9375rem] leading-[1.3125rem] text-pretty">
            {w.official.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </div>
        </section>
      )}
      {w.also.length > 0 && (
        <section className="border-t border-line pt-[11px] pb-1">
          <h3 className="text-[0.8125rem] leading-[1.125rem] font-semibold text-ink-2">{t("Also in effect here")}</h3>
          <ul>
            {w.also.map((x) => (
              <li key={x.alert.id}>
                <button type="button" onClick={() => openWhatToDo(x.alert)} className="flex min-h-11 w-full items-center gap-3 py-2 text-left text-[0.9375rem] leading-[1.3125rem]">
                  <span className="min-w-0 flex-1">
                    <b className="block font-[650] break-words">
                      {x.action} <span className="font-normal text-ink-2">{x.name}</span>
                    </b>
                    <span className="block text-pretty">{x.instructionLine}</span>
                  </span>
                  <ChevronRight className="size-[1.125rem] shrink-0 text-ink-2" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

const loadDetail = () => import("../radar/alert-detail").then((m) => m.AlertDetail);

/** The full warning as its agency wrote it, while the details' own code isn't there. */
function PlainText({ alert: a }: { alert: WeatherAlert }) {
  const t = useT();
  return (
    <div className="space-y-3 border-t border-line pt-3 pb-4 text-[0.9375rem] leading-[1.3125rem] text-pretty">
      {inEnglish(a, t) && <p className="text-[0.8125rem] text-ink-2">{t("In English:")}</p>}
      {[a.headline, a.description && withoutCodes(a.description), a.instruction].filter(Boolean).map((text, i) => (
        <p key={i} lang={langOf(a, t)} className="whitespace-pre-line">
          {text}
        </p>
      ))}
    </div>
  );
}

/**
 * The two sheets behind the slab's buttons, for every page: a dialog in the
 * middle on computers, a sheet from the bottom on phones. Drawn once, by
 * <OpeningHost>. Escape, the backdrop and Close close it, Tab stays inside,
 * the focus goes back to the button, and the page behind stays put.
 *
 * What to do is in every page from its start: no file, no connection and no update of the app comes between somebody and
 * the steps. The full text's code (its map tags, times and links) comes with an alert for the place, or once the page is
 * quiet; without it the agency's words stand there plain.
 */
export function WarningSheets({ model: m }: { model: OpeningModel }) {
  const t = useT();
  const view = useWarningSheet((s) => s.view);
  const mode = useAppStore((s) => s.mode);
  const setMode = useAppStore((s) => s.setMode);
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const client = useSyncExternalStore(never, () => true, () => false);
  const open = !!view;
  const quiet = useQuiet();
  const { Part: AlertDetail } = useDialogPart(loadDetail, view?.kind === "read", quiet || m.opening.alerts.length > 0);
  useDialogFocus(box, open);
  useScrollLock(open);

  // Opening one, and going from the steps to the full text: start at the top, and read out the new title.
  const page = view && `${view.kind} ${view.alert.id}`;
  useEffect(() => {
    if (!page) return;
    const id = requestAnimationFrame(() => {
      box.current?.focus({ preventScroll: true });
      box.current?.scrollTo(0, 0);
      body.current?.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [page]);

  // One of the place's own, seen in its list while the sheet is open: when a later answer leaves it out, it's over here.
  const a = view && latest(view.alert, m.opening.alerts);
  const key = a && `${view.alert.id} ${m.place.lat},${m.place.lon}`;
  const inList = !!a && m.opening.alerts.some((x) => x.id === a.id);
  const [listed, setListed] = useState<string | null>(null);
  if (inList && listed !== key) setListed(key);

  if (!client) return null;
  const { now } = m.say;
  const name = a && warningName(a, t);
  const agency = a && agencyOf(a, t);
  const until = a && untilText(a, m.say);
  const over = !!a && !inEffect([a], now).length;
  const gone = !over && !inList && !!a && listed === key && isAnswered(m.opening);
  const title = a && (view.kind === "do" ? whatToDo(a, [], m.say).title : name);
  const sub = a && oneStop([over || gone ? null : view.kind === "do" ? [name, until].filter(Boolean).join(" ") : until && until.charAt(0).toUpperCase() + until.slice(1), agency].filter(Boolean).map((x) => `${x}.`).join(" "));

  return createPortal(
    <Fade
      show={!!a}
      className="fixed inset-0 z-[70] flex flex-col justify-end [container-type:size] bg-black/60 md:items-center md:justify-center md:p-4 print:hidden"
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        // Without this the press itself would take the focus off the button it goes back to.
        e.preventDefault();
        closeWarningSheet();
      }}
    >
      {a && (
        <div
          ref={box}
          role="dialog"
          aria-modal="true"
          aria-labelledby="warning-sheet-title"
          aria-describedby="warning-sheet-sub"
          tabIndex={-1}
          className={cn(
            BOX_ROOMY,
            "flex max-h-[calc(100dvh-40px)] min-h-0 w-full flex-col overflow-y-auto overscroll-contain rounded-t-[var(--radius-sheet)] border-t border-line bg-surface-1 text-ink outline-none [--focus-offset:-2px] md:max-h-[min(780px,100%)] md:max-w-[480px] md:rounded-[var(--radius-panel)] md:border",
          )}
          onKeyDown={(e) => {
            if (e.key === "Escape") closeWarningSheet();
            // The page's shortcuts (Radar's Escape, 1 to 6 for the pages) aren't for a sheet over it.
            if (e.key !== "Tab" && !e.ctrlKey && !e.metaKey) e.stopPropagation();
          }}
        >
          {/* Beside the title, and still there when all of the sheet scrolls. */}
          <div className="sticky top-0 z-10 flex h-0 shrink-0 items-start justify-end pr-3 [--spacing:min(0.25rem,6px)]">
            <IconButton label={t("Close")} onClick={closeWarningSheet} className="mt-3.5 border-line bg-surface-1 max-[17rem]:border">
              <X className="size-5" aria-hidden />
            </IconButton>
          </div>
          <div className="flex shrink-0 items-start gap-2 px-5 pt-[18px] pb-3.5">
            {view.from === "do" && (
              <IconButton label={t("Back to what to do")} onClick={() => openWhatToDo(a)} className="-mt-1 -ml-2">
                <ArrowLeft className="size-5" aria-hidden />
              </IconButton>
            )}
            {/* The X has its place at the right. With very large text only the title is shorter for it: the lines under it lie below the X. */}
            <div className="min-w-0 flex-1 min-[17rem]:pr-9 pointer-coarse:min-[17rem]:pr-11">
              <div className="@container max-[17rem]:pr-6">
                <h2 id="warning-sheet-title" style={{ fontSize: fitWords(title ?? "", 1.625) }} className="leading-[1.19] font-bold tracking-[-0.025em] text-balance break-words">
                  {title}
                </h2>
              </div>
              <p id="warning-sheet-sub" className="mt-1 text-[0.84375rem] leading-[1.1875rem] text-ink-2">
                {sub}
              </p>
              {/* For whoever reads Spanish on a phone set to English (daily/in-spanish at the end of Daily). */}
              {t.lang === "en" && (
                <button type="button" lang="es" onClick={() => useAppStore.setState({ language: "es" })} className="min-h-11 underline">
                  Ver en español
                </button>
              )}
              {(over || gone) && <p className="mt-1 text-[0.84375rem] leading-[1.1875rem] font-semibold">{over ? t("This one has ended.") : t("This one is no longer listed for this place.")}</p>}
            </div>
          </div>
          <div
            ref={body}
            // The arrow keys scroll it, once the Tab key is on it.
            tabIndex={0}
            role="group"
            aria-labelledby="warning-sheet-title"
            className={cn(BODY_ROOMY, "shrink-0 overscroll-contain px-5")}
          >
            {view.kind === "do" ? <WhatToDoBody alert={a} model={m} /> : !AlertDetail ? <PlainText alert={a} /> : <AlertDetail key={a.id} alert={a} own now={now} tracked={hasTrackedTime(a, m.tracks, m.lead, m.place, now)} timeZone={m.say.timeZone} hideTitle whole className="border-t border-line pt-3 pb-4" />}
          </div>
          <div className="grid shrink-0 gap-2.5 border-t border-line px-5 pt-3 pb-[calc(env(safe-area-inset-bottom)_+_16px)] md:pb-5">
            {view.kind === "do" ? (
              <Button className={outline} onClick={() => openWarningText(a, "do")}>
                {t("Read the full warning")}
              </Button>
            ) : (
              // Already there: the map behind the sheet shows it.
              mode !== "severe" && (
                <Button
                  className={outline}
                  onClick={() => {
                    closeWarningSheet();
                    setMode("severe");
                  }}
                >
                  {t("Open radar")}
                </Button>
              )
            )}
            <Button className={outline} onClick={closeWarningSheet}>
              {t("Close")}
            </Button>
          </div>
        </div>
      )}
    </Fade>,
    document.body,
  );
}
