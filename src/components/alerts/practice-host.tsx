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
  // It stays, also when the next list doesn't have it any more: the practice never comes back by itself.
  if (check.kind === "real" && !real) setReal({ ...check, stopped: running });

  // A page the browser keeps for the way back would still have it.
  useEffect(() => {
    window.addEventListener("pagehide", onClose);
    return () => window.removeEventListener("pagehide", onClose);
  }, [onClose]);

  const { lat, lon } = useAppStore((s) => s.location);
  const name = usePlaceName();
  const safeColors = useSafeColors();
  const mayStart = useCallback(async () => (await ask()).kind === "clear", [ask]);

  if (real) return <RealNotice alert={real.alert} place={real.place} stopped={real.stopped} onClose={onClose} />;
  if (check.kind === "real") return null;
  return <Practice place={{ lat, lon, name }} town={placeInSentence(name)} clear={check.kind} beside={<RealBeside warnings={beside} onShown={onClose} />} ask={mayStart} safeColors={safeColors} onRunning={setRunning} onClose={onClose} />;
}
