"use client";

import { useForecast } from "@/hooks/queries";
import { useLayerInfo, useLayerNotes } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import { loopWords, NO_DATA_WORDS, NOTE_WORDS, PROBLEM_WORDS, ruleText } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { clockIn } from "@/lib/weather/view";
import type { ShownLayer } from "@/store/layer-draft";
import type { PaneFeed } from "../frame-sources";
import { usePro } from "../pro-context";
import { NoDataSwatch, Swatch } from "./swatch";

const ACTION = "min-h-6 rounded-[3px] font-medium text-accent hover:underline pointer-coarse:min-h-11 [@container_(height<480px)]:min-h-0 [@container_(height<480px)]:py-px";
/** In a low panel the parts of the box dissolve into one line of words that wraps. */
const LOW = "[@container_(height<480px)]:contents";

/**
 * What a panel with a radar layer always says: the layer's own name, that it's
 * a custom layer, what its colors mean, where there's no data to tell, and the
 * way back to normal radar. Everything from the layer is text.
 */
export function LayerLegend({ layer, feed, onNormal, onEdit }: { layer: ShownLayer; feed: PaneFeed; onNormal: () => void; onEdit?: () => void }) {
  const t = useT();
  const { sync } = usePro();
  const loop = feed.layer;
  const { untold, notes } = useLayerNotes(loop, sync);
  const info = useLayerInfo(loop, sync);
  const timeZone = useForecast().data?.timezone;
  const rules = info?.rules.filter((r) => r.color !== "none") ?? [];
  const problem = loop?.problem ? t(PROBLEM_WORDS[loop.problem]) : loop?.mistakes.length && !info ? t("There's a mistake in this layer's code.") : feed.empty ? t(PROBLEM_WORDS["no-scans"]) : !info ? t("Loading") : null;
  const name = info?.name || layer.name;
  return (
    // A box in the corner. In a low panel, where that would cover the storm, it runs along the bottom instead.
    <section
      data-tour="pane-legend"
      aria-label={t("Legend of {name}", { name })}
      className={cn(
        "absolute bottom-1.5 left-1.5 z-[5] flex max-h-[min(52cqh,20rem)] w-max max-w-[min(16rem,72cqw)] flex-col rounded-[var(--radius-control)] border border-line bg-canvas/85 text-[11px] leading-snug text-ink-2 backdrop-blur-sm",
        "[@container_(height<480px)]:max-w-[calc(100cqw-4.25rem)] [@container_(height<480px)]:flex-row [@container_(height<480px)]:flex-wrap [@container_(height<480px)]:gap-x-3 [@container_(height<480px)]:overflow-y-auto [@container_(height<480px)]:px-2 [@container_(height<480px)]:py-1",
      )}
    >
      <div className={cn("px-2 pt-1.5", LOW)}>
        <p className="line-clamp-2 font-semibold break-words text-ink">{name}</p>
        <p>{t("custom layer")}</p>
      </div>
      <div className={cn("min-h-0 overflow-y-auto px-2 py-1", LOW)}>
        {rules.length + Number(untold) > 0 && (
          <ul className={cn("space-y-0.5 [@container_(height<480px)]:space-y-0", LOW)}>
            {rules.map((r, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <Swatch color={r.color} className="mt-[1.5px]" />
                <span className="min-w-0 break-words text-ink">{ruleText(t, r)}</span>
              </li>
            ))}
            {untold && (
              <li className="flex items-start gap-1.5">
                <NoDataSwatch className="mt-[1.5px]" />
                <span>{t(NO_DATA_WORDS)}</span>
              </li>
            )}
          </ul>
        )}
        {notes.map((n) => (
          <p key={n} className={cn("mt-1 [@container_(height<480px)]:mt-0", n === "checking" && "transition-opacity delay-1000 starting:opacity-0")}>
            {t(NOTE_WORDS[n])}
          </p>
        ))}
        {/* Always there, so that a screen reader says what comes into it. */}
        <div role="status" className="[&>*]:mt-1 [@container_(height<480px)]:contents [@container_(height<480px)]:[&>*]:mt-0">
          {problem && <p>{problem}</p>}
          {loop && loopWords(t, loop, (time) => clockIn(timeZone, time, t.locale)).map((x) => <p key={x}>{x}</p>)}
        </div>
      </div>
      <div className={cn("flex flex-wrap gap-x-3 border-t border-line px-2 py-0.5", LOW)}>
        <button type="button" onClick={onNormal} className={ACTION}>
          {t("Normal radar")}
        </button>
        {onEdit && (
          <button type="button" onClick={onEdit} className={ACTION}>
            {t(layer.draft ? "Open the editor" : "Change this layer")}
          </button>
        )}
      </div>
    </section>
  );
}
