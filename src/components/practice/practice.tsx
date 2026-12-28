"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { LatLon } from "@/lib/geo";
import { useT } from "@/lib/i18n/use-t";
import { HOMES, shortFor, staysIn, stepsFor, type Home } from "@/lib/practice/homes";
import { FRAMES, frameUrl } from "@/lib/practice/storm";
import { duration, frameAt, isConfirmed, isOver, minutesLeft, passed, sayAt, SPEED, stageAt, type Length, type Moment } from "@/lib/practice/timeline";
import { ADVICE } from "@/lib/warning-advice";
import { cn } from "@/lib/utils";
import { button, PracticeFrame } from "./frame";
import { PracticeMap } from "./practice-map";
import { hasVoice, hush, onVoices, sayAloud } from "./voice";

/** What is known of real warnings, in one word: all that the practice is ever told about them. */
export type Clear = "clear" | "asking" | "unknown" | "unanswered" | "abroad";

const moment = (): Moment => ({ own: Date.now(), even: performance.now() });
const TICK_MS = 250;

type Pictures = { state: "loading" } | { state: "failed" } | { state: "ready"; by: ReadonlyMap<string, HTMLImageElement> };

/** All of the radar pictures before it starts: from then on it needs no connection. */
function usePictures(safeColors: boolean) {
  const [got, setGot] = useState<Pictures>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    const load = async (id: string) => {
      const img = new Image();
      img.src = frameUrl(id, safeColors);
      await img.decode();
      return [id, img] as const;
    };
    Promise.all(FRAMES.map((f) => load(f.id))).then(
      (all) => live && setGot({ state: "ready", by: new Map(all) }),
      () => live && setGot({ state: "failed" }),
    );
    return () => {
      live = false;
    };
  }, [safeColors, attempt]);
  const again = () => {
    setGot({ state: "loading" });
    setAttempt((n) => n + 1);
  };
  return { pictures: got, again };
}

function Choice<T extends string>({ title, value, options, onPick }: { title: string; value: T; options: { value: T; label: string; note?: string }[]; onPick: (v: T) => void }) {
  return (
    <fieldset className="mt-5">
      <legend className="text-base font-[650]">{title}</legend>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        {options.map((o) => (
          <label key={o.value} className={cn("flex min-h-11 cursor-pointer items-start gap-2.5 rounded-[var(--radius-control)] border-2 px-3 py-2", o.value === value ? "border-practice bg-surface-2" : "border-line")}>
            <input type="radio" name={title} checked={o.value === value} onChange={() => onPick(o.value)} className="mt-1 size-4 shrink-0 accent-practice" />
            <span className="min-w-0">
              <b className="block font-[650]">{o.label}</b>
              {o.note && <span className="block text-sm text-ink-2">{o.note}</span>}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const PAGE = "mx-auto max-w-2xl px-4 py-4 text-base leading-relaxed text-pretty break-words";
const TITLE = "text-xl leading-tight font-[700]";

interface Run {
  length: Length;
  quiet: boolean;
  home: Home;
  started: Moment;
  /** Where the storm goes: the place as it was at the start. */
  place: LatLon;
  name: string;
  town: string | null;
}

/**
 * The practice warning: what it is, the warning itself, and how long it took. Everything about it is in this
 * component's memory: gone when it's closed.
 *
 * It's told where the person's place is and, in one word, whether real warnings are known to be none. It can't see
 * them, and has nothing to tell anyone with (safety.test.ts).
 */
export function Practice({
  place,
  town,
  clear,
  beside,
  flood,
  outside,
  ask,
  safeColors,
  onRunning,
  onClose,
}: {
  place: LatLon & { name: string };
  /** The place's name for the middle of a sentence; null for "My location". */
  town: string | null;
  clear: Clear;
  /** Real warnings that run for days, drawn by whoever knows them: above the start button, and on the result page, where one that came meanwhile is first seen. */
  beside: React.ReactNode;
  /** Real warnings are in effect here in which nobody may go to a basement, or out of the house, for an exercise. */
  flood: boolean;
  outside: boolean;
  /** Asks once more, right before the start; false when it must not start. */
  ask: () => Promise<boolean>;
  safeColors: boolean;
  onRunning: (on: boolean) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { pictures, again } = usePictures(safeColors);
  const [length, setLength] = useState<Length>("short");
  const [quiet, setQuiet] = useState(false);
  const [home, setHome] = useState<Home>("house");
  const [starting, setStarting] = useState(false);
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState<Moment>(moment);
  const [took, setTook] = useState<number | null>(null);
  const [thought, setThought] = useState(false);
  const [ended, setEnded] = useState<"done" | "unknown" | null>(null);
  const voice = useSyncExternalStore(onVoices, () => hasVoice(t.lang), () => false);
  const alive = useRef(true);
  const top = useRef<HTMLDivElement>(null);

  const elapsed = run ? passed(run.started, now) : 0;
  const storm = run ? elapsed * SPEED[run.length] : 0;
  const running = run != null && ended == null;
  if (running && clear !== "clear" && clear !== "asking") setEnded("unknown");
  else if (running && isOver(storm)) setEnded("done");

  useEffect(() => {
    onRunning(running);
    if (!running) return;
    const tick = setInterval(() => setNow(moment()), TICK_MS);
    return () => clearInterval(tick);
  }, [running, onRunning]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      hush();
    };
  }, []);

  const stay = run != null && (thought || (took == null && staysIn(run.home, outside)));
  const waiting = running && clear === "asking";
  const said = useMemo(() => (run && running ? sayAt(storm, { safe: took != null, quiet: run.quiet, stay, t }) : null), [run, running, storm, took, stay, t]);
  const say = ended === "done" ? t("The practice is over.") : ended ? t("The practice has ended.") : waiting ? t("Checking for real warnings.") : (said?.line ?? null);
  const aloud = run != null && !run.quiet;
  useEffect(() => {
    if (aloud && say) sayAloud(t, say);
  }, [aloud, say, t]);

  // Every new screen starts at its top.
  const screen = ended ?? (run ? "run" : "start");
  useEffect(() => {
    top.current?.parentElement?.scrollTo(0, 0);
    top.current?.focus({ preventScroll: true });
  }, [screen]);

  const start = async () => {
    setStarting(true);
    const may = await ask();
    if (!alive.current) return;
    setStarting(false);
    if (!may) return;
    const at = moment();
    setNow(at);
    setTook(null);
    setThought(false);
    setEnded(null);
    setRun({ length, quiet, home, started: at, place: { lat: place.lat, lon: place.lon }, name: place.name, town });
  };
  const safeNow = useCallback(() => {
    const at = moment();
    setNow(at);
    if (!run || took != null) return;
    setTook(passed(run.started, at));
    setThought(staysIn(run.home, outside));
  }, [run, took, outside]);
  const reset = () => {
    hush();
    setRun(null);
    setTook(null);
    setEnded(null);
  };

  let body: React.ReactNode;
  if (ended === "unknown") {
    body = (
      <div className={PAGE}>
        <h2 className={TITLE}>{t("The practice has ended")}</h2>
        <p className="mt-3">{t("We can't check all real warnings right now, so the practice can't go on. Make sure that you have another way to get warnings.")}</p>
        <button type="button" className={button("solid", "mt-5 w-full sm:w-auto")} onClick={onClose}>
          {t("Close")}
        </button>
      </div>
    );
  } else if (ended === "done") body = <Results run={run!} took={took} thought={thought} beside={beside} flood={flood} outside={outside} onAgain={reset} onClose={onClose} />;
  else if (waiting) {
    body = (
      <div className={PAGE}>
        <h2 className={TITLE}>{t("Checking for real warnings")}</h2>
        <p className="mt-3">{t("Real warnings come first. The practice goes on when we know there is none.")}</p>
      </div>
    );
  } else if (run && pictures.state === "ready") {
    body = <Warning run={run} flood={flood} outside={outside} stay={stay} storm={storm} took={took} picture={pictures.by.get(frameAt(storm).id)!} onSafe={safeNow} onFinish={() => setEnded("done")} />;
  } else {
    const why =
      clear === "asking"
        ? t("Checking for real warnings…")
        : clear === "unknown"
          ? t("We can't check for real warnings right now, so the practice can't start. It needs a connection.")
          : clear === "unanswered"
            ? t("The list of all warnings couldn't be checked right now, so the practice can't start. Try again in a few minutes.")
            : clear === "abroad"
              ? t("The practice only works for places in the United States, where we can check for real warnings.")
              : pictures.state === "loading"
                ? t("Loading the radar…")
                : null;
    body = (
      <div className={PAGE}>
        <h2 className={TITLE}>{t("Practice a tornado warning")}</h2>
        <p className="mt-3">
          {town
            ? t("You see a real tornado's radar, moved to {place}. When the warning comes, go to your safe place and tap the button. At the end you see how long it took.", { place: town })
            : t("You see a real tornado's radar, moved to where you are. When the warning comes, go to your safe place and tap the button. At the end you see how long it took.")}
        </p>
        <p className="mt-3">{t("The tornado crossed Andover, Kansas, on April 29, 2022. It badly damaged many homes, and no one in it died. This is not a forecast, and none of it is happening now.")}</p>
        <p className="mt-3 border-l-4 border-practice pl-3">
          {t("If you have lived through a tornado, this may bring it back. You don't have to do this. The quiet version has no voice and no countdown, and you can stop at any time at the top of the screen.")}
        </p>
        <p className="mt-3 font-[650]">{t("Tell the people around you first that this is practice.")}</p>
        <p className="mt-3">{t("The storm keeps the size and direction it had in Kansas. Near a coast, a border or mountains it can look out of place: a real one would look different there.")}</p>
        <Choice title={t("Where do you live?")} value={home} onPick={setHome} options={HOMES.map((h) => ({ value: h.id, label: t(h.label) }))} />
        {HOMES.map(
          (h) =>
            h.id === home &&
            h.title && (
              <div key={h.id} role="status" className="mt-3 border-l-4 border-practice pl-3">
                <h3 className="font-[650]">{t(h.title)}</h3>
                <p>{t(h.text!)}</p>
                <p className="text-sm text-ink-2">{t("From the National Weather Service's tornado safety pages.")}</p>
                <p className="mt-2">
                  <b className="font-[650]">{t("Our own advice:")}</b> {t(h.ours!)}
                </p>
              </div>
            ),
        )}
        <Choice
          title={t("How long")}
          value={length}
          onPick={setLength}
          options={[
            { value: "short", label: t("Short, 2 and a half minutes"), note: t("The storm goes 6 times faster than it did.") },
            { value: "full", label: t("Full, 15 minutes"), note: t("As fast as it really was.") },
          ]}
        />
        <Choice
          title={t("How")}
          value={quiet ? "quiet" : "loud"}
          onPick={(v) => setQuiet(v === "quiet")}
          options={[
            { value: "loud", label: voice ? t("With a voice and a countdown") : t("With a countdown"), note: voice ? t("The voice says “practice” first, every time.") : t("This device has no voice for it.") },
            { value: "quiet", label: t("Quiet version"), note: t("No voice and no countdown.") },
          ]}
        />
        {beside}
        <Careful flood={flood} outside={outside} />
        <div role="status" className="mt-5 min-h-6 text-sm text-ink-2">
          {pictures.state === "failed" ? t("The radar couldn't be loaded.") : why}
        </div>
        {pictures.state === "failed" ? (
          <button type="button" className={button("solid", "mt-2 w-full")} onClick={again}>
            {t("Try again")}
          </button>
        ) : (
          <button type="button" className={button("solid", "mt-2 w-full text-lg")} disabled={why != null || starting} onClick={() => void start()}>
            {t("Start the practice")}
          </button>
        )}
        <p className="mt-4 text-sm text-ink-2">
          {t("If a real warning to act on comes for one of your places in the United States, the practice stops and you see the real one. Nothing about your practice is saved or sent.")}
        </p>
      </div>
    );
  }

  return (
    <PracticeFrame say={say} onStop={onClose} stopLabel={running ? t("Stop") : t("Close")}>
      <div ref={top} tabIndex={-1} className="flow-root h-full outline-none">
        {body}
      </div>
    </PracticeFrame>
  );
}

/** The practice warning on the screen. */
function Warning({ run, flood, outside, stay, storm, took, picture, onSafe, onFinish }: { run: Run; flood: boolean; outside: boolean; stay: boolean; storm: number; took: number | null; picture: HTMLImageElement; onSafe: () => void; onFinish: () => void }) {
  const t = useT();
  const stage = stageAt(storm);
  const left = minutesLeft(storm);
  return (
    <div className="min-h-full md:grid md:h-full md:grid-cols-[minmax(22rem,30rem)_1fr]">
      <div className="min-w-0 md:overflow-y-auto">
        <section aria-label={t("Practice tornado warning")} className="relative isolate m-3 overflow-hidden rounded-[var(--radius-panel)] border-4 border-dashed border-practice bg-surface-1 px-3.5 py-3">
          <Behind />
          <h2 className="text-base leading-snug font-[650]">{run.town ? t("Practice tornado warning for {place}", { place: run.town }) : t("Practice tornado warning")}</h2>
          {took == null ? (
            <>
              <p className="mt-1 font-bold tracking-[-0.02em] break-words" style={{ fontSize: "min(2rem, 10vw)", lineHeight: 1.1 }}>
                {t(ADVICE.tornado.action)}
              </p>
              <p className="mt-1.5 text-[0.9375rem] leading-snug">{stay ? t("Don't go out today. Think of the sturdy building you would go to, and how you get there. Practice the way another day.") : t(shortFor(run.home, flood))}</p>
            </>
          ) : (
            <>
              <p className="mt-1 text-xl leading-tight font-bold">{stay ? t("You know where you would go") : t("You are in your safe place")}</p>
              <p className="mt-1 text-[0.9375rem] leading-snug">{stay ? t("Practice the way another day, when the weather is safe.") : t("It took you {time}. Stay there until it has passed.", { time: duration(took, t) })}</p>
            </>
          )}
          {/* No countdown in the quiet version. */}
          <p className="mt-2 text-lg leading-snug font-[650] tabular-nums">
            {stage === "passed" ? t("The tornado has passed.") : stage === "here" ? t("The tornado would be here now.") : run.quiet ? t("The tornado is on its way.") : t.plural(left, "The tornado is about {n} minute away", "The tornado is about {n} minutes away")}
          </p>
          {isConfirmed(storm) && stage === "coming" && <p className="mt-1 text-[0.9375rem] leading-snug">{t("Update: radar shows a tornado on the ground.")}</p>}
          {run.length === "short" && !run.quiet && <p className="mt-1 text-sm text-ink-2">{t("These minutes run 6 times faster than real ones.")}</p>}
          {took == null ? (
            <button type="button" className={button("solid", "mt-3 min-h-14 w-full text-lg")} onClick={onSafe}>
              {stay ? t("I know where I'd go") : t("I'm in my safe place")}
            </button>
          ) : (
            <button type="button" className={button("line", "mt-3 w-full")} onClick={onFinish}>
              {t("Finish the practice")}
            </button>
          )}
          {/* Under the button: on a small phone it would push that off the first screen while the time runs. The instruction above it goes by the real weather already. */}
          {took == null && <Careful flood={flood} outside={outside} />}
        </section>
        <div className="mx-3 mb-3 h-[45vh] max-h-80 min-h-44 md:hidden">
          <MapWithNote run={run} picture={picture} />
        </div>
        <section className="px-4 pb-4">
          <h2 className="text-base font-[650]">{took == null || stay ? t("What to do in a real tornado warning") : t("Look around you while you wait")}</h2>
          <ul className="mt-1">
            {took == null || stay
              ? stepsFor(run.home, flood).map((s) => (
                  <li key={s.id} className="border-t border-line py-2.5 text-[0.9375rem] leading-snug text-pretty">
                    <b className="block font-[650]">{t(s.title)}</b>
                    {t(s.text)}
                  </li>
                ))
              : LOOK_AROUND.map((line) => (
                  <li key={line} className="border-t border-line py-2.5 text-[0.9375rem] leading-snug text-pretty">
                    {t(line)}
                  </li>
                ))}
          </ul>
        </section>
      </div>
      <div className="hidden min-h-0 p-3 pl-0 md:block">
        <MapWithNote run={run} picture={picture} />
      </div>
    </div>
  );
}

/** Real weather in which an exercise has its limits, before the start and while it runs. */
function Careful({ flood, outside }: { flood: boolean; outside: boolean }) {
  const t = useT();
  if (!flood && !outside) return null;
  return (
    <div data-careful="" className="mt-3 space-y-1 border-l-4 border-ink pl-3 text-[0.9375rem] leading-snug">
      <p className="font-[650]">{t("This part is real:")}</p>
      {flood && <p>{t("A flood warning is in effect here. Don't go into a basement that can flood, also not for practice.")}</p>}
      {outside && <p>{t("The weather outside isn't safe. Practice only inside your home.")}</p>}
    </div>
  );
}

/** The word again behind the warning's text, all over: also a cut-out piece of the screen says what it is. */
function Behind() {
  const t = useT();
  return (
    <div aria-hidden data-behind="" className="pointer-events-none absolute -inset-8 -z-10 -rotate-12 overflow-hidden text-center text-[1.75rem] leading-[1.6] font-[800] tracking-[0.08em] break-words text-practice opacity-25 select-none">
      {Array.from({ length: 80 }, () => t("PRACTICE")).join(" ")}
    </div>
  );
}

function MapWithNote({ run, picture }: { run: Run; picture: HTMLImageElement }) {
  const t = useT();
  const desktop = useSyncExternalStore(onWidth, isWide, () => false);
  const box = useRef<HTMLDivElement>(null);
  // One map only: the other of the two is hidden.
  const [shown, setShown] = useState(false);
  useEffect(() => setShown((box.current?.getClientRects().length ?? 0) > 0), [desktop]);
  return (
    <figure ref={box} className="flex h-full flex-col overflow-hidden rounded-[var(--radius-panel)] border-4 border-dashed border-practice">
      <div className="relative min-h-0 flex-1">{shown && <PracticeMap place={run.place} name={run.name} picture={picture} />}</div>
      <figcaption className="on-practice px-2.5 py-1 text-[0.8125rem] leading-snug">{t("Practice: the radar of a storm in 2022, moved here from Andover, Kansas")}</figcaption>
    </figure>
  );
}
const WIDE = "(min-width: 48rem), (min-width: 40rem) and (max-height: 26.25rem)";
const isWide = () => window.matchMedia(WIDE).matches;
function onWidth(changed: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", changed);
  return () => mq.removeEventListener("change", changed);
}

/*
 * What to look for in the safe place, and what to have there. From the Storm Prediction Center's tornado safety page
 * (https://www.spc.noaa.gov/faq/tornado/safety.html: no windows, heavy things on the floor above, a mattress or thick
 * blankets, a helmet), the NWS's preparedness kit (https://www.weather.gov/owlie/emergencysupplieskit) and its page on
 * preparing (https://www.weather.gov/safety/tornado-prepare: pets, a nearby building for who has no safe room).
 */
export const LOOK_AROUND: readonly string[] = [
  "Is there a window or a glass door? Another room may be safer.",
  "Is something very heavy on the floor above you, like a piano or a refrigerator? Move away from under it.",
  "Can you cover your head and body? A mattress, thick blankets or a helmet protect you from flying debris.",
  "Is everyone here, and your pets?",
];
export const HAVE_READY: readonly string[] = [
  "Sturdy shoes for everyone",
  "A flashlight and extra batteries",
  "A battery-powered radio or a NOAA Weather Radio",
  "Thick blankets or a mattress, and helmets if you have them",
  "A first aid kit and a whistle to call for help",
  "Water, and food for your pets",
];

function Results({ run, took, thought, beside, flood, outside, onAgain, onClose }: { run: Run; took: number | null; /** They only thought of the way, in weather nobody should be out in. */ thought: boolean; beside: React.ReactNode; flood: boolean; outside: boolean; onAgain: () => void; onClose: () => void }) {
  const t = useT();
  return (
    <div className={PAGE}>
      <h2 className={TITLE}>{t("The practice is over")}</h2>
      {beside}
      <Careful flood={flood} outside={outside} />
      {/* The time, and what matters. No praise and no blame: neither for three seconds nor for none. */}
      <p className="mt-3 text-lg leading-snug font-[650]">{thought ? t("You know where you would go. Practice the way another day, when the weather is safe.") : took == null ? t("There is no time: “I'm in my safe place” wasn't tapped.") : t("It took you {time} to get to your safe place.", { time: duration(took, t) })}</p>
      <p className="mt-2">{t("A real warning can leave you a few minutes, or no time at all: some tornadoes come without one. When it comes, go right away.")}</p>
      <p className="mt-2">{t("In Andover on April 29, 2022, the tornado was at this spot about 9 minutes after the warning. The first forecast had it arriving 5 minutes later than it did.")}</p>
      <h3 className="mt-5 text-base font-[650]">{t("Have this ready in your safe place")}</h3>
      <ul className="mt-1 list-disc pl-5">
        {HAVE_READY.map((line) => (
          <li key={line} className="py-0.5">
            {t(line)}
          </li>
        ))}
      </ul>
      <p className="mt-3">{t("No basement or inside room, or a mobile home? Find a sturdy building nearby now that you can get to quickly.")}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className={button("solid", "min-w-min flex-1")} onClick={onClose}>
          {t("Done")}
        </button>
        <button type="button" className={button("line", "min-w-min flex-1")} onClick={onAgain}>
          {t("Practice again")}
        </button>
      </div>
      <p className="mt-4 text-sm text-ink-2">
        {run.length === "short" ? t("The storm went 6 times faster than it did; your time is in real seconds.") : t("The storm went as fast as it did.")}{" "}
        {t("Sources: the National Weather Service's warning and damage survey of April 29, 2022, and its tornado safety pages.")}
      </p>
    </div>
  );
}
