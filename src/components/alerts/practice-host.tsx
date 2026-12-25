"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useRealWarnings } from "@/hooks/use-real-warnings";
import { useOnline } from "@/hooks/use-online";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { placeInSentence } from "@/lib/opening";
import { barsFor, cautions, GO_ON_MS, isSameWarning, moreSerious, placeKey, START_MS, type RealWarning } from "@/lib/real-warnings";
import { useAppStore } from "@/store/app-store";
import { Practice } from "../practice/practice";
import { usePlaceName } from "../shell/place-header";
import { RealBar, RealBeside, RealNotice } from "./real-notice";

interface Real extends RealWarning {
  /** A practice was going on. */
  stopped: boolean;
  /** The place's newest list doesn't have it any more. */
  over: boolean;
  /** Counts up with every other warning, not with a newer message of the same one. */
  nth: number;
}

/** The id of the warning the page's red bar shows (shell/red-bar), as it is on the page: its code comes late, or not at all. */
const toldByPage = () => document.querySelector("[data-red-bar]")?.getAttribute("data-red-bar") || null;
const onPage = (look: () => void) => {
  const seen = new MutationObserver(look);
  seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-red-bar"] });
  return () => seen.disconnect();
};

function Bars({ real, counted, onShown }: { real: RealWarning; counted: readonly RealWarning[]; onShown: () => void }) {
  const said = barsFor(real, counted, useSyncExternalStore(onPage, toldByPage, () => null));
  return said.map((w) => <RealBar key={w.place.selected ? "here" : "there"} real={w} onShown={onShown} />);
}

/**
 * Stands between the practice warning and the real ones, and is the only code that knows both. It tells the practice in
 * one word whether real warnings are known to be none; as soon as there is one, the practice isn't drawn any more and the
 * real one is. Opened by a tap in the alert settings, and gone when the page is left.
 *
 * `bar`: the real warning's screen was closed. While it's in effect the page goes on saying so: here, or in its own red bar.
 */
export default function PracticeHost({ bar, onBar, onClose }: { bar: boolean; onBar: () => void; /** `back`: to the page it was opened on. */ onClose: (back: boolean) => void }) {
  const [running, setRunning] = useState(false);
  const [real, setReal] = useState<Real | null>(null);
  const { check, more, ask } = useRealWarnings(running ? GO_ON_MS : START_MS, real?.place);
  // The most serious one, always: its screen covers all of this one, so nothing else could tell of a worse one that comes.
  // Once there was one, the practice never comes back by itself, also when that one is over.
  // The one on the screen gives way to a lesser one, or is said to be over, only when its place's whole list hasn't got it.
  const surely = !!real && more.whole.includes(placeKey(real.place));
  if (check.kind === "real") {
    const now = { alert: check.alert, place: check.place, others: check.others };
    const other = !real || real.over || real.alert.id !== now.alert.id || real.others !== now.others || placeKey(real.place) !== placeKey(now.place) || real.place.selected !== now.place.selected;
    if (other && (!real || real.over || surely || moreSerious(now.alert, real.alert) >= 0))
      setReal({ ...now, stopped: real?.stopped ?? running, over: false, nth: (real?.nth ?? 0) + (real && isSameWarning(real, now) ? 0 : 1) });
  } else if (real && !real.over && surely) setReal({ ...real, over: true });

  // A page the browser keeps for the way back would still have it.
  useEffect(() => {
    const leave = () => onClose(false);
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [onClose]);

  const done = bar && !!real?.over;
  useEffect(() => {
    if (done) onClose(false);
  }, [done, onClose]);

  const { lat, lon } = useAppStore((s) => s.location);
  const name = usePlaceName();
  const safeColors = useSafeColors();
  // With a connection it's the weather service that didn't answer, or not in full.
  const online = useOnline();
  const { flood, outside } = cautions(more.beside);
  const mayStart = useCallback(async () => (await ask()).kind === "clear", [ask]);

  if (real) {
    const left = () => onClose(false);
    if (bar) return real.over ? null : <Bars real={real} counted={more.counted} onShown={left} />;
    const close = () => {
      if (real.over) return onClose(true);
      setReal({ ...real, stopped: false });
      onBar();
    };
    return <RealNotice key={real.nth} real={real} stopped={real.stopped} over={real.over} onShown={left} onClose={close} />;
  }
  if (check.kind === "real" || bar) return null;
  return (
    <Practice
      place={{ lat, lon, name }}
      town={placeInSentence(name)}
      clear={check.kind === "unknown" && online ? "unanswered" : check.kind}
      beside={<RealBeside warnings={more.beside} unchecked={more.unchecked} onShown={() => onClose(false)} />}
      flood={flood}
      outside={outside}
      ask={mayStart}
      safeColors={safeColors}
      onRunning={setRunning}
      onClose={() => onClose(true)}
    />
  );
}
