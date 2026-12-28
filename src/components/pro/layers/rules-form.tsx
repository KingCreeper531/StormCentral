"use client";

import { ArrowDown, ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { startOf, withNewRule } from "@/lib/pro/layers/controls";
import { LAYER_COLORS, LIMITS, type LayerColor, type LayerRule, type LayerRules, type ReadName } from "@/lib/pro/layers/model";
import { COLOR_WORDS, ruleText, TEXT_WORDS } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { Button, IconButton } from "../../ui/button";
import { onRovingKey } from "../../ui/roving";
import { ConditionForm } from "./condition-form";
import { INPUT, LINKISH, NOTE } from "./fields";
import { Swatch } from "./swatch";
import { useCheckedText } from "./use-checked-text";

const COLORS = [...(Object.keys(LAYER_COLORS) as LayerColor[]), "none"] as const;
/** What another condition starts with: the first of these that the color doesn't look at yet. */
const NEXT_READ: ReadName[] = ["rain", "rotation", "correlation", "zdr", "wind", "from_place", "from_radar", "storm_wind"];

/**
 * A layer as sliders and pickers: its colors from the first that counts to the
 * last, each with what has to be true for it. One is open at a time.
 * `counts`: how many spots each has in the picture on screen.
 */
export function RulesForm({ rules, counts, onChange }: { rules: LayerRules; counts: readonly number[] | null; onChange: (rules: LayerRules) => void }) {
  const t = useT();
  const [open, setOpen] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  /** The color whose button gets the focus next: one that was added, moved, or is next to a deleted one. */
  const [focus, setFocus] = useState<{ at: number } | null>(null);
  useEffect(() => {
    if (focus) list.current?.querySelector<HTMLElement>(`[data-rule="${focus.at}"]`)?.focus();
  }, [focus]);
  const all = rules.rules;
  const put = (next: LayerRule[], at: number | null, focusAt = at) => {
    onChange({ ...rules, rules: next });
    if (at != null) setOpen(at);
    if (focusAt != null) setFocus({ at: focusAt });
  };
  const edit = (i: number, patch: Partial<LayerRule>) => put(all.with(i, { ...all[i]!, ...patch }), null);
  const move = (i: number, to: number) => put(all.toSpliced(i, 1).toSpliced(to, 0, all[i]!), to);
  return (
    <div className="space-y-2">
      <p className={NOTE}>{t("Each spot gets the first color here that fits it. The order counts.")}</p>
      <ol ref={list} className="space-y-1.5">
        {all.map((r, i) => (
          <RuleCard
            key={i}
            at={i}
            rule={r}
            count={counts && r.color !== "none" ? (counts[i] ?? null) : null}
            open={open === i}
            onOpen={() => setOpen(open === i ? -1 : i)}
            onChange={(patch) => edit(i, patch)}
            onUp={i > 0 ? () => move(i, i - 1) : undefined}
            onDown={i < all.length - 1 ? () => move(i, i + 1) : undefined}
            onDelete={all.length > 1 ? () => put(all.toSpliced(i, 1), null, Math.min(i, all.length - 2)) : undefined}
          />
        ))}
      </ol>
      <Button
        size="sm"
        disabled={all.length >= LIMITS.rules}
        onClick={() => {
          const next = withNewRule(all);
          put(next.rules, next.at);
        }}
      >
        <Plus className="size-4" aria-hidden />
        {t("Add a color")}
      </Button>
      {all.length >= LIMITS.rules && <p className={NOTE}>{t("A layer can have {n} colors.", { n: LIMITS.rules })}</p>}
    </div>
  );
}

function RuleCard({
  at,
  rule,
  count,
  open,
  onOpen,
  onChange,
  onUp,
  onDown,
  onDelete,
}: {
  at: number;
  rule: LayerRule;
  count: number | null;
  open: boolean;
  onOpen: () => void;
  onChange: (patch: Partial<LayerRule>) => void;
  onUp?: () => void;
  onDown?: () => void;
  onDelete?: () => void;
}) {
  const t = useT();
  const id = useId();
  const miles = useAppStore((s) => s.units.distance === "mi");
  const { all } = rule;
  const more = useRef<HTMLButtonElement>(null);
  const name = rule.color === "none" && !rule.label ? `${t(COLOR_WORDS.none)}: ${ruleText(t, { ...rule, text: "" })}` : ruleText(t, { ...rule, text: "" });
  const spots = count == null ? null : count ? t.plural(count, "1 spot in this scan", "{count} spots in this scan", { count: count.toLocaleString(t.locale) }) : t("Nothing in this scan");
  const add = () => {
    const read = NEXT_READ.find((r) => !all.some((c) => c.read === r)) ?? "rain";
    onChange({ all: [...all, startOf(read, miles)] });
  };
  return (
    <li className="rounded-[var(--radius-control)] border border-line bg-surface-1">
      <h3>
        <button type="button" data-rule={at} aria-expanded={open} aria-controls={`${id}-body`} onClick={onOpen} className="flex w-full items-start gap-2 rounded-[var(--radius-control)] px-2 py-1.5 text-left hover:bg-surface-2 pointer-coarse:min-h-11">
          <ChevronRight aria-hidden className={cn("mt-0.5 size-3.5 shrink-0 text-ink-2 transition-transform", open && "rotate-90")} />
          <Swatch color={rule.color} className="mt-0.5 size-3.5" />
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] leading-snug font-medium break-words text-ink">{name}</span>
            {spots && <span className="block text-[11px] text-ink-2 tabular-nums">{spots}</span>}
          </span>
        </button>
      </h3>
      <div id={`${id}-body`} hidden={!open} className="space-y-3 border-t border-line p-2.5">
        <ColorPicker value={rule.color} onChange={(color) => onChange({ color })} />
        {rule.color === "none" ? <p className={NOTE}>{t("These places stay empty, whatever the colors below say.")}</p> : <LabelField value={rule.label} placeholder={ruleText(t, { label: "", text: "", all })} onChange={(label) => onChange({ label })} />}
        <div className="space-y-2">
          <p className="label">{t(all.length ? "Where" : "Where nothing above fits")}</p>
          {all.map((c, i) => (
            <div key={i} className="space-y-2">
              {i > 0 && <p className="text-[11px] font-semibold text-ink-2">{t("and")}</p>}
              <ConditionForm
                value={c}
                onChange={(next) => onChange({ all: all.with(i, next) })}
                onRemove={() => {
                  onChange({ all: all.toSpliced(i, 1) });
                  more.current?.focus();
                }}
              />
            </div>
          ))}
          <button ref={more} type="button" onClick={add} className={LINKISH}>
            <Plus className="size-3.5" aria-hidden />
            {t(all.length ? "And something else has to be true" : "Add a condition")}
          </button>
        </div>
        <div className="flex justify-end gap-0.5 border-t border-line pt-1.5">
          <IconButton size="sm" label={t("Move this color up")} disabled={!onUp} onClick={onUp}>
            <ArrowUp className="size-4" aria-hidden />
          </IconButton>
          <IconButton size="sm" label={t("Move this color down")} disabled={!onDown} onClick={onDown}>
            <ArrowDown className="size-4" aria-hidden />
          </IconButton>
          <IconButton size="sm" variant="danger" label={t("Delete this color")} disabled={!onDelete} onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden />
          </IconButton>
        </div>
      </div>
    </li>
  );
}

function ColorPicker({ value, onChange }: { value: LayerColor | "none"; onChange: (c: LayerColor | "none") => void }) {
  const t = useT();
  return (
    <div>
      <p className="label">{t("Color")}</p>
      <div role="radiogroup" aria-label={t("Color")} onKeyDown={(e) => onRovingKey(e, "radio")} className="mt-1 grid w-max grid-cols-7 gap-1">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={t(COLOR_WORDS[c])}
            title={t(COLOR_WORDS[c])}
            tabIndex={value === c ? 0 : -1}
            onClick={() => onChange(c)}
            className={cn("grid size-[26px] place-items-center rounded-[5px] border-2 text-ink-2 pointer-coarse:size-11", value === c ? "border-ink" : "border-transparent hover:border-line-strong forced-colors:border-[Canvas]")}
          >
            <Swatch color={c} className="size-[18px] pointer-coarse:size-7" />
          </button>
        ))}
      </div>
    </div>
  );
}

/** What the legend says for a color. A text that isn't taken stays here, with the reason, and the layer keeps the one from before. */
function LabelField({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (label: string) => void }) {
  const t = useT();
  const { text, problem, props } = useCheckedText(value, LIMITS.label, onChange);
  return (
    <label className="block">
      <span className="label">{t("In the legend")}</span>
      <input {...props} value={text} placeholder={placeholder} className={cn(INPUT, "mt-1 w-full")} />
      {problem && <span className="mt-1 block text-[11.5px] leading-snug text-nogo">{t(TEXT_WORDS[problem])}</span>}
    </label>
  );
}
