"use client";

import { useCallback, useEffect, useState } from "react";
import { useRealWarnings } from "@/hooks/use-real-warnings";
import { useSafeColors } from "@/hooks/use-safe-colors";
import { placeInSentence } from "@/lib/opening";
import { GO_ON_MS, START_MS, type RealCheck } from "@/lib/real-warnings";
import { useAppStore } from "@/store/app-store";
import { Practice } from "../practice/practice";
import { usePlaceName } from "../shell/place-header";
import { RealBeside, RealNotice } from "./real-notice";

type Real = Extract<RealCheck, { kind: "real" }> & { stopped: boolean };

/**
 * Stands between the practice warning and the real ones, and is the only code that knows both. It tells the practice in
 * one word whether real warnings are known to be none; as soon as there is one, the practice isn't drawn any more and the
 * real one is. Opened by a tap in the alert settings, and gone when the page is left.
 */
export default function PracticeHost({ onClose }: { onClose: () => void }) {
  const [running, setRunning] = useState(false);
  const { check, beside, ask } = useRealWarnings(running ? GO_ON_MS : START_MS);
  const [real, setReal] = useState<Real | null>(null);
  // It stays, also when the next list doesn't have it any more: the practice never comes back by itself. But a worse one
  // that comes after it takes its place: this covers the whole screen, so nothing else could tell of it. A lesser one only
  // when the first is surely over: a list that is only a part may just not have it.
  if (check.kind === "real" && real?.alert.id !== check.alert.id && (!real || check.whole || check.alert.rank >= real.alert.rank)) setReal({ ...check, stopped: real?.stopped ?? running });

  // A page the browser keeps for the way back would still have it.
  useEffect(() => {
    window.addEventListener("pagehide", onClose);
    return () => window.removeEventListener("pagehide", onClose);
  }, [onClose]);

  const { lat, lon } = useAppStore((s) => s.location);
  const name = usePlaceName();
  const safeColors = useSafeColors();
  const mayStart = useCallback(async () => (await ask()).kind === "clear", [ask]);

  if (real) return <RealNotice key={real.alert.id} over={check.kind === "clear"} alert={real.alert} place={real.place} stopped={real.stopped} onClose={onClose} />;
  if (check.kind === "real") return null;
  return <Practice place={{ lat, lon, name }} town={placeInSentence(name)} clear={check.kind} beside={<RealBeside warnings={beside} onShown={onClose} />} ask={mayStart} safeColors={safeColors} onRunning={setRunning} onClose={onClose} />;
}
