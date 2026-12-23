"use client";

import { useEffect, useRef, useState } from "react";
import { useLayerCode, useMistakeWords } from "@/hooks/use-layer-code";
import { useLayerCounts } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import { needs, PROBLEM_WORDS, ruleText, SAVE_WORDS } from "@/lib/pro/layers/words";
import { nameIn } from "@/lib/pro/layers/text";
import { change, closeDraft, saveDraft, takeOver, useLayerSeen } from "@/store/layer-draft";
import type { LayerDraft } from "@/store/pro-store";
import { Button } from "../../ui/button";
import { usePro } from "../pro-context";
import { CodeLines, WithCode } from "./code-editor";
import { NOTE } from "./fields";
import { PanelPicker, type PaneChoice } from "./panel-picker";
import { Swatch } from "./swatch";

/**
 * A layer that a link brought: its name, what its colors mean and its code,
 * with the picture on the map next to it. It's kept only when somebody says so.
 */
export function SharedLayer({ draft, panes }: { draft: LayerDraft; panes: PaneChoice[] }) {
  const t = useT();
  const { sync } = usePro();
  const read = useLayerCode(draft.code);
  const loop = useLayerSeen((s) => (draft.on && s.id === draft.id ? s.loop : null));
  const counts = useLayerCounts(loop, sync);
  const [problem, setProblem] = useState<string | null>(null);
  const say = useMistakeWords(!!read?.mistakes.length);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const info = read?.info;
  const name = info?.name || nameIn(draft.code) || t("Without a name");
  const keep = (then?: () => void) => {
    const r = saveDraft();
    if (!r.ok) return setProblem(t(SAVE_WORDS[r.why]));
    then?.();
  };
  return (
    <div className="space-y-3 p-3">
      <div>
        <h3 ref={title} tabIndex={-1} className="text-[15px] font-semibold break-words text-ink outline-none">
          {name}
        </h3>
        <p className={NOTE}>{t("Somebody shared this layer with you. It isn't kept yet.")}</p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="primary" onClick={() => keep(closeDraft)}>
          {t("Keep it")}
        </Button>
        <Button size="sm" onClick={takeOver}>
          {t("Change this layer")}
        </Button>
        <Button size="sm" variant="ghost" onClick={closeDraft}>
          {t("Don't keep it")}
        </Button>
      </div>
      {problem && (
        <p role="alert" className="text-[12px] text-nogo">
          {problem}
        </p>
      )}
      <PanelPicker panes={panes} value={draft.pane} onChange={(pane) => change({ pane, on: true })} />
      {info && (
        <section className="space-y-1.5">
          <h4 className="label">{t("Its colors")}</h4>
          <ol className="space-y-1.5">
            {info.rules.map((r, i) => (
              <li key={i} className="flex items-start gap-2 text-[12px] leading-snug">
                <Swatch color={r.color} className="mt-0.5" />
                <span className="min-w-0 break-words">
                  <span className="text-ink">{r.color === "none" ? t("Stays empty") : ruleText(t, r)}</span>
                  {/* Under a legend's own words: what is really looked at. */}
                  {(r.label || r.color === "none") && <span className="block text-ink-2">{ruleText(t, { ...r, label: "" })}</span>}
                </span>
              </li>
            ))}
          </ol>
          {needs(info).map((n) => (
            <p key={n} className={NOTE}>
              {t(n)}
            </p>
          ))}
        </section>
      )}
      <div aria-live="polite" className={NOTE}>
        {loop?.problem ? t(PROBLEM_WORDS[loop.problem]) : counts?.every((n) => !n) ? t("None of its colors fit anything in this scan.") : ""}
        {!!read?.mistakes.length && (
          <>
            <p className="text-ink">{t("There's a mistake in this layer's code.")}</p>
            {read.mistakes.slice(0, 3).map((m, i) => (
              <p key={i}>
                {t("Line {n}", { n: m.line })}: <WithCode text={say(m.text)} />
              </p>
            ))}
          </>
        )}
      </div>
      <details className="group border-t border-line pt-2">
        <summary className="cursor-pointer list-none text-[12px] font-semibold text-ink-2 pointer-coarse:py-3.5 [&::-webkit-details-marker]:hidden">
          <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden>
            ›
          </span>
          {t("Its code")}
        </summary>
        <div className="mt-2 overflow-hidden rounded-[var(--radius-control)] border border-line bg-canvas">
          <CodeLines code={draft.code} />
        </div>
      </details>
      <p className={NOTE}>{t("A layer can only color the radar on your map. It can't read anything of yours, go online or send alerts.")}</p>
    </div>
  );
}
