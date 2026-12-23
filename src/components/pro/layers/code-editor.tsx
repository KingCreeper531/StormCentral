"use client";

import { Check, CircleAlert } from "lucide-react";
import { Fragment, useId, useImperativeHandle, useRef } from "react";
import { useMistakeWords, type LayerRead } from "@/hooks/use-layer-code";
import { useLasting } from "@/hooks/use-lasting";
import { useT } from "@/lib/i18n/use-t";
import { lines, type TokenKind } from "@/lib/pro/layers/highlight";
import { isLayerColor, LAYER_COLORS, LIMITS, READ_NAMES, readOf, type LayerColor, type Mistake } from "@/lib/pro/layers/model";
import { COLOR_WORDS, READ_WORDS, unitSign } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { LINKISH, NOTE } from "./fields";
import { Swatch } from "./swatch";

const LOOK: Record<TokenKind, string> = {
  word: "text-(--code-word)",
  read: "text-(--code-read)",
  color: "underline decoration-2 underline-offset-2",
  number: "text-(--code-number)",
  unit: "text-(--code-unit)",
  text: "text-ink",
  note: "text-ink-2 italic",
  call: "text-(--code-call)",
};

/** Mixed with the theme's own ink, so that they read on any theme: lighter on a dark one, darker on a light one. */
const tint = (color: string) => `color-mix(in oklab, ${color} 58%, var(--color-ink))`;
const TINTS = { "--code-word": tint("#2f6fe4"), "--code-read": tint("#0f9d6b"), "--code-number": tint("#d07a00"), "--code-unit": tint("#d07a00"), "--code-call": tint("#c93a86") } as React.CSSProperties;

/** The same letters in the same places, so that the colored text lies exactly under what's typed. */
const TYPE = "m-0 border-0 py-2 pr-2 pl-8 font-mono text-[12px] leading-[1.6] tracking-normal whitespace-pre-wrap [overflow-wrap:anywhere] [font-variant-ligatures:none] [tab-size:2]";

/** A layer's code with its colors, line by line. Only text, whoever wrote it. */
export function CodeLines({ code, marked, className }: { code: string; marked?: ReadonlySet<number>; className?: string }) {
  return (
    <div className={cn(TYPE, "text-ink", className)} style={TINTS}>
      {lines(code).map((line, i) => (
        <div key={i} className={cn("relative", marked?.has(i + 1) && "bg-nogo/10")}>
          <span aria-hidden className={cn("absolute top-0 -left-8 w-6 text-right text-[10px] leading-[1.92] select-none", marked?.has(i + 1) ? "font-semibold text-ink" : "text-ink-3")}>
            {i + 1}
          </span>
          {line.length
            ? line.map((tok, k) => (
                <span key={k} className={tok.kind ? LOOK[tok.kind] : undefined} style={tok.kind === "color" && isLayerColor(tok.text) ? { textDecorationColor: LAYER_COLORS[tok.text] } : undefined}>
                  {tok.text}
                </span>
              ))
            : "\u200b"}
        </div>
      ))}
    </div>
  );
}

export interface CodeEditorHandle {
  focus: () => void;
}

/**
 * Stormy code for one layer: a plain text box over the same text in color, so
 * the keyboard, spell checkers, screen readers and undo work as in any other.
 * Tab leaves it, as everywhere on the page.
 */
export function CodeEditor({ code, read, good, shown, onChange, ref }: { code: string; read: LayerRead | null; /** The last code that worked, when it isn't this one. */ good: string | null; /** The map shows that one meanwhile. */ shown: boolean; onChange: (code: string) => void; ref?: React.Ref<CodeEditorHandle> }) {
  const t = useT();
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => ({ focus: () => box.current?.focus() }), []);
  const mistakes = read?.mistakes ?? [];
  // While a word is half typed there's always a mistake: they're told once the typing rests.
  const told = useLasting(mistakes.length > 0, 700);
  const say = useMistakeWords(mistakes.length > 0);
  const marked = new Set(told ? mistakes.map((m) => m.line) : []);

  /** Puts text where the cursor is. */
  const insert = (text: string) => {
    const el = box.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const before = code.slice(0, a);
    const space = /[\w)]$/.test(before) ? " " : "";
    const next = before + space + text + code.slice(b);
    if (next.length > LIMITS.code) return;
    onChange(next);
    el.focus();
    // Once the new text is in the box.
    requestAnimationFrame(() => el.setSelectionRange(a + space.length + text.length, a + space.length + text.length));
  };
  const goTo = (m: Mistake) => {
    box.current?.focus();
    box.current?.setSelectionRange(m.from, m.to);
  };
  return (
    <div className="space-y-2.5">
      <div>
        <label htmlFor={id} className="sr-only">
          {t("Stormy code")}
        </label>
        <div className={cn("relative overflow-hidden rounded-[var(--radius-control)] border bg-canvas focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent", told ? "border-nogo/60" : "border-line")}>
          <div aria-hidden>
            <CodeLines code={code} marked={marked} className="min-h-52" />
          </div>
          <textarea
            ref={box}
            id={id}
            value={code}
            maxLength={LIMITS.code}
            aria-describedby={`${id}-state`}
            aria-invalid={told || undefined}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return;
              // The next line starts where this one does.
              const el = e.currentTarget;
              const indent = /^ */.exec(code.slice(code.lastIndexOf("\n", el.selectionStart - 1) + 1, el.selectionStart))![0];
              if (!indent) return;
              e.preventDefault();
              const at = el.selectionStart + 1 + indent.length;
              onChange(`${code.slice(0, el.selectionStart)}\n${indent}${code.slice(el.selectionEnd)}`);
              requestAnimationFrame(() => el.setSelectionRange(at, at));
            }}
            className={cn(TYPE, "absolute inset-0 size-full resize-none overflow-hidden bg-transparent text-transparent caret-(--color-ink) outline-none selection:bg-accent/30 selection:text-transparent")}
          />
        </div>
      </div>
      <div id={`${id}-state`} aria-live="polite" className="text-[12px]">
        {told && mistakes.length ? (
          <ul className="space-y-1.5">
            {mistakes.map((m, i) => (
              <li key={i} className="flex gap-2">
                <CircleAlert className="mt-0.5 size-3.5 shrink-0 text-nogo" aria-hidden />
                <div className="min-w-0 space-y-0.5 leading-snug">
                  <p className="break-words text-ink">
                    <button type="button" onClick={() => goTo(m)} className="font-semibold text-accent hover:underline">
                      {t("Line {n}", { n: m.line })}
                    </button>{" "}
                    <WithCode text={say(m.text)} />
                  </p>
                  {m.hint && (
                    <p className="break-words text-ink-2">
                      <WithCode text={say(m.hint)} />
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : read?.failed ? (
          <p className="text-ink-2">{t("The code can't be checked right now.")}</p>
        ) : (
          read?.info && (
            <p className="flex items-center gap-1.5 text-ink-2">
              <Check className="size-3.5 text-go" aria-hidden />
              {t("No mistakes")}
            </p>
          )
        )}
      </div>
      {told && good != null && (
        <p className={NOTE}>
          {shown && `${t("The map still shows the last code that worked.")} `}
          <button type="button" onClick={() => onChange(good)} className={LINKISH}>
            {t(shown ? "Go back to it" : "Go back to the last code that worked")}
          </button>
        </p>
      )}
      <details className="group border-t border-line pt-2">
        <summary className="cursor-pointer list-none text-[12px] font-semibold text-ink-2 pointer-coarse:py-3.5 [&::-webkit-details-marker]:hidden">
          <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden>
            ›
          </span>
          {t("Words to use")}
        </summary>
        <div className="space-y-3 pt-2">
          <p className={NOTE}>
            <WithCode text={t("A layer has a name, then a line for each color: `color pink \"Hail\" where rain > 55 dBZ`. Join conditions with `and`, `or` and `not`. A line that starts with `#` is a note for people.")} />
          </p>
          <dl className="space-y-1.5">
            {READ_NAMES.map((r) => (
              <div key={r}>
                <dt>
                  <Word text={r} onUse={insert} /> <span className="text-[11.5px] text-ink">{t(READ_WORDS[r].name)}{readOf(r).unit !== "number" && `, ${unitSign(readOf(r).unit)}`}</span>
                </dt>
                <dd className={NOTE}>{t(READ_WORDS[r].about)}</dd>
              </div>
            ))}
          </dl>
          <p className={NOTE}>
            <WithCode text={t("One scan ago is the same word with `_before`. What grew by 10 dBZ or more:")} /> <Word text="rain - rain_before >= 10 dBZ" onUse={insert} />
          </p>
          <div>
            <p className="label">{t("Colors")}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {(Object.keys(LAYER_COLORS) as LayerColor[]).map((c) => (
                <Word key={c} text={c} title={t(COLOR_WORDS[c])} onUse={insert}>
                  <Swatch color={c} />
                </Word>
              ))}
              <Word text="none" title={t(COLOR_WORDS.none)} onUse={insert}>
                <Swatch color="none" />
              </Word>
            </div>
          </div>
        </div>
      </details>
    </div>
  );
}

/** A word of the language. Pressing it puts it where the cursor is. */
function Word({ text, title, onUse, children }: { text: string; title?: string; onUse: (text: string) => void; children?: React.ReactNode }) {
  const t = useT();
  return (
    <button
      type="button"
      title={title}
      aria-label={t("Put {word} into the code", { word: text })}
      onClick={() => onUse(text)}
      className="inline-flex min-h-6 items-center gap-1 rounded-[4px] border border-line bg-surface-2 px-1.5 font-mono text-[11.5px] text-ink hover:border-line-strong pointer-coarse:min-h-11"
    >
      {children}
      {text}
    </button>
  );
}

/** Words with code between `backticks`. */
export function WithCode({ text }: { text: string }) {
  return text.split("`").map((x, i) =>
    i % 2 ? (
      <code key={i} className="rounded-[3px] bg-surface-2 px-1 font-mono text-[0.95em] break-words text-ink">
        {x}
      </code>
    ) : (
      <Fragment key={i}>{x}</Fragment>
    ),
  );
}
