"use client";

import { CircleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { useLasting } from "@/hooks/use-lasting";
import { usePart } from "@/hooks/use-part";
import { useT } from "@/lib/i18n/use-t";
import { WORDS_AFTER_MS } from "@/lib/loading-words";
import { askAgain } from "@/lib/until-there";
import { cn } from "@/lib/utils";

type Load<P> = () => Promise<React.ComponentType<P>>;

/**
 * The code of a layer few people have on (`on`): nobody else loads it. A load that fails is tried again until it's
 * there (at once when the layer is switched on anew), unless the server no longer has the file (`gone`). `failed` stays until then, not taken back for each new try.
 */
export function useLayerPart<P>(load: Load<P>, on: boolean, urgent = false) {
  const { Part, failed, gone, retry } = usePart(load, on);
  const [missing, setMissing] = useState(false);
  if (missing !== (on && !Part && (missing || failed))) setMissing(!missing);
  useEffect(() => {
    if (on) retry();
  }, [on, retry]);
  useEffect(() => {
    if (failed && !gone) return askAgain(retry, urgent);
  }, [failed, gone, retry, urgent]);
  return { Part, failed: missing || failed, gone };
}

/**
 * Such a part. `says`: what stands in its place while its file is late, and when it can't be had. What explains a layer
 * needs that: a map without a word about it would read as "nothing here". `load` has to be the same function every time.
 */
export function LayerPart<P extends object>({ load, on = true, urgent, props, says }: { load: Load<P>; on?: boolean; /** It tells of a warning (lib/until-there). */ urgent?: boolean; props: P; says?: { loading: string; failed: string; /** Its card; without one it's a line in another. */ card?: string } }) {
  const t = useT();
  const { Part, failed, gone } = useLayerPart(load, on, urgent);
  const late = useLasting(on && !Part && !failed, WORDS_AFTER_MS);
  if (!on) return null;
  if (Part) return <Part {...props} />;
  if (!says || !(failed || late)) return null;
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[0.6875rem] leading-[1.35] text-ink-2", says.card)}>
      <span className="flex min-w-0 items-start gap-1.5">
        {failed && <CircleAlert className="mt-px size-3.5 shrink-0 text-caution" aria-hidden />}
        {!failed ? says.loading : gone ? t("There's a new version of Storm Central. Reload the page to go on.") : says.failed}
      </span>
      {gone && (
        <button type="button" onClick={() => window.location.reload()} className="font-medium text-accent hover:underline pointer-coarse:min-h-11">
          {t("Reload")}
        </button>
      )}
    </div>
  );
}

/** Draws its children once the part that explains them is there. */
export function OnceThere({ load, children }: React.PropsWithChildren<{ load: Load<never> }>) {
  return useLayerPart(load, true).Part ? children : null;
}
