"use client";

import { CircleHelp, X } from "lucide-react";
import { useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { digits } from "@/lib/pro/layers/code";
import { howsOf, inUnit, rangeOf, sliderColors, startOf, withHow } from "@/lib/pro/layers/controls";
import { READ_NAMES, readOf, READS, type Condition, type How, type Op, type ReadName } from "@/lib/pro/layers/model";
import { HOW_WORDS, OP_WORDS, READ_WORDS, unitSign } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { useAppStore } from "@/store/app-store";
import { IconButton } from "../../ui/button";
import { INPUT, LINKISH, NOTE } from "./fields";

/** One thing that has to be true: what's measured, over or under how much. */
export function ConditionForm({ value: c, onChange, onRemove }: { value: Condition; onChange: (c: Condition) => void; onRemove: () => void }) {
  const t = useT();
  const id = useId();
  const [help, setHelp] = useState(false);
  const miles = useAppStore((s) => s.units.distance === "mi");
  const place = useAppStore((s) => s.location.name);
  const range = rangeOf(c);
  const { units } = readOf(c.read);
  const words = READ_WORDS[c.read];
  const sign = unitSign(c.unit);
  const hows = howsOf(c.read);
  const colors = sliderColors(c, range);
  // Nearly always it's about now. For the rest there's a list, or one press to get to it.
  const plain = c.how === "now" && !readOf(c.read).signed;
  const over = c.op === ">" || c.op === ">=";
  const at = Math.min(100, Math.max(0, ((c.value - range.min) / (range.max - range.min)) * 100));
  return (
    <div role="group" aria-label={t(words.name)} className="space-y-1.5">
      <div className="flex items-center gap-1">
        <select aria-label={t("What to look at")} value={c.read} onChange={(e) => onChange(startOf(e.target.value as ReadName, miles))} className={cn(INPUT, "flex-1")}>
          {READ_NAMES.map((r) => (
            <option key={r} value={r}>
              {t(READ_WORDS[r].name)}
            </option>
          ))}
        </select>
        <IconButton size="sm" label={t("What does this mean?")} aria-expanded={help} aria-controls={`${id}-help`} onClick={() => setHelp(!help)}>
          <CircleHelp className="size-4" aria-hidden />
        </IconButton>
        <IconButton size="sm" label={t("Take this condition out")} onClick={onRemove}>
          <X className="size-4" aria-hidden />
        </IconButton>
      </div>
      <p id={`${id}-help`} hidden={!help} className={NOTE}>
        {t(words.about)}
      </p>
      {!plain && hows.length > 1 && (
        <select aria-label={t("Which value of it")} value={c.how} onChange={(e) => onChange(withHow(c, e.target.value as How))} className={cn(INPUT, "w-full")}>
          {hows.map((h) => (
            <option key={h} value={h}>
              {t(HOW_WORDS[h])}
            </option>
          ))}
        </select>
      )}
      <div className="flex items-center gap-1.5">
        <select aria-label={t("Over or under")} value={c.op} onChange={(e) => onChange({ ...c, op: e.target.value as Op })} className={cn(INPUT, "flex-1")}>
          {(Object.keys(OP_WORDS) as Op[]).map((op) => (
            <option key={op} value={op}>
              {t(OP_WORDS[op])}
            </option>
          ))}
        </select>
        <NumberField label={t("Value")} value={c.value} step={range.step} onChange={(value) => onChange({ ...c, value })} />
        {units ? (
          <select
            aria-label={t("Unit")}
            value={c.unit}
            onChange={(e) => onChange({ ...c, unit: e.target.value, value: inUnit(c.value, c.unit, e.target.value, READS[c.read].range[2]) })}
            className={cn(INPUT, "w-[4.75rem] shrink-0")}
          >
            {units.map((u) => (
              <option key={u} value={u}>
                {unitSign(u)}
              </option>
            ))}
          </select>
        ) : (
          sign && <span className="w-8 shrink-0 text-[12px] text-ink-2">{sign}</span>
        )}
      </div>
      <div>
        <input
          type="range"
          aria-label={`${t(words.name)}: ${t(OP_WORDS[c.op])}`}
          aria-valuetext={`${digits(c.value)}${sign && ` ${sign}`}`}
          min={range.min}
          max={range.max}
          step={range.step}
          value={c.value}
          onChange={(e) => onChange({ ...c, value: Number(e.target.value) })}
          className="block h-6 w-full accent-[var(--color-accent)] pointer-coarse:h-11"
        />
        {/* The colors that normal radar gives these values; what doesn't count is dim. */}
        {colors && (
          <div aria-hidden className="relative mx-2 h-1.5 overflow-hidden rounded-[2px]" style={{ background: `linear-gradient(90deg, ${colors.map((s) => `${s.color} ${(s.at * 100).toFixed(1)}%`).join(", ")})` }}>
            <span className="absolute inset-y-0 bg-surface-1/80" style={over ? { left: 0, width: `${at}%` } : { left: `${at}%`, right: 0 }} />
          </div>
        )}
      </div>
      {plain && hows.length > 1 && (
        <button type="button" onClick={() => onChange(withHow(c, "change"))} className={LINKISH}>
          {t("Compare with one scan ago")}
        </button>
      )}
      {c.read === "from_place" && <p className={NOTE}>{t("Measured from {place}.", { place })}</p>}
    </div>
  );
}

/** A number that can be typed: what's half typed stays until it's one. */
function NumberField({ label, value, step, onChange }: { label: string; value: number; step: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      inputMode="decimal"
      aria-label={label}
      step={step}
      value={text ?? digits(value)}
      onChange={(e) => {
        setText(e.target.value);
        const v = e.target.valueAsNumber;
        if (Number.isFinite(v) && Math.abs(v) < 1e6) onChange(v);
      }}
      onBlur={() => setText(null)}
      className={cn(INPUT, "w-[4.75rem] shrink-0 font-mono")}
    />
  );
}
