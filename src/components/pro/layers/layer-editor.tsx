"use client";

import { ArrowLeft, Link2, Redo2, Undo2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useLayerCode } from "@/hooks/use-layer-code";
import { useLayerCounts, useLayerInfo, useLayerNotes } from "@/hooks/use-pane-layer";
import { useT } from "@/lib/i18n/use-t";
import { codeOf } from "@/lib/pro/layers/code";
import { LIMITS, type LayerRules } from "@/lib/pro/layers/model";
import { renamed } from "@/lib/pro/layers/saved";
import { nameIn } from "@/lib/pro/layers/text";
import { PROBLEM_WORDS, SAVE_WORDS, TEXT_WORDS, WHY_WORDS } from "@/lib/pro/layers/words";
import { cn } from "@/lib/utils";
import { change, closeDraft, saveDraft, unsaved, useLayerSeen } from "@/store/layer-draft";
import { useLayerStore } from "@/store/layer-store";
import type { LayerDraft } from "@/store/pro-store";
import { Button, IconButton } from "../../ui/button";
import { Toggle } from "../../ui/toggle";
import { Tabs } from "../../ui/tabs";
import { usePro } from "../pro-context";
import { CodeEditor, type CodeEditorHandle } from "./code-editor";
import { BOX, INPUT, LINKISH, NOTE, OFF } from "./fields";
import { PanelPicker, type PaneChoice } from "./panel-picker";
import { RulesForm } from "./rules-form";
import { ShareLayer } from "./share-layer";
import { useCheckedText } from "./use-checked-text";

/** Changes that follow each other this fast are taken back together: a slider that moved, a word that was typed. */
const TOGETHER_MS = 800;
const MOST_STEPS = 100;

/** What was there before, step by step, for this visit to the editor. */
function useSteps(code: string, put: (code: string) => void) {
  const [steps, setSteps] = useState<{ back: string[]; on: string[]; at: number }>({ back: [], on: [], at: 0 });
  return {
    write: (next: string) => {
      if (next === code) return;
      const now = Date.now();
      setSteps((s) => ({ back: now - s.at < TOGETHER_MS && s.back.length ? s.back : [...s.back.slice(-MOST_STEPS), code], on: [], at: now }));
      put(next);
    },
    undo: steps.back.length
      ? () => {
          setSteps({ back: steps.back.slice(0, -1), on: [...steps.on, code], at: 0 });
          put(steps.back.at(-1)!);
        }
      : undefined,
    redo: steps.on.length
      ? () => {
          setSteps({ back: [...steps.back, code], on: steps.on.slice(0, -1), at: 0 });
          put(steps.on.at(-1)!);
        }
      : undefined,
  };
}

/** Making or changing one layer: its name, its colors with sliders or as Stormy code, and what becomes of it. The map follows. */
export function LayerEditor({ draft, panes }: { draft: LayerDraft; panes: PaneChoice[] }) {
  const t = useT();
  const id = useId();
  const { sync } = usePro();
  const { code } = draft;
  const read = useLayerCode(code);
  const { write, undo, redo } = useSteps(code, (next) => change({ code: next }));
  const kept = useLayerStore((s) => s.layers.some((l) => l.id === draft.id));
  const loop = useLayerSeen((s) => (draft.on && s.id === draft.id ? s.loop : null));
  const counts = useLayerCounts(loop, sync);
  const pictured = useLayerInfo(loop, sync);
  const { notes } = useLayerNotes(loop, sync);
  const still = notes.includes("no-motion") || notes.includes("same-spot");
  const [sharing, setSharing] = useState(false);
  const [state, setState] = useState<{ text: string; bad: boolean; code: string } | null>(null);
  const editor = useRef<CodeEditorHandle>(null);
  const nameField = useRef<HTMLInputElement>(null);

  // The map shows the newest code without a mistake.
  const works = read?.info ? read.code : null;
  useEffect(() => {
    if (works != null && works !== draft.good) change({ good: works });
  }, [works, draft.good]);
  // A layer can be saved with a mistake: then there's no code that worked to go back to.
  const [worked, setWorked] = useState(false);
  if (works != null && !worked) setWorked(true);
  const good = draft.good !== code && (worked || loop?.info) ? draft.good : null;

  // Someone who makes a new one names it first.
  const fresh = !kept && !unsaved(draft);
  const [start] = useState(fresh);
  useEffect(() => {
    if (start) nameField.current?.select();
    else nameField.current?.focus({ preventScroll: true });
  }, [start]);

  // ── The sliders' side ──
  // What they wrote is what they show; a code from elsewhere (undo, the editor) is read first.
  const [form, setForm] = useState<{ code: string; rules: LayerRules } | null>(null);
  const fromCode = read?.info?.sliders;
  const rules = form?.code === code ? form.rules : read?.code === code ? (fromCode ?? null) : (form?.rules ?? fromCode ?? null);
  const [tooLong, setTooLong] = useState(false);
  const writeRules = (next: LayerRules) => {
    const text = codeOf(next);
    setTooLong(text.length > LIMITS.code);
    if (text.length > LIMITS.code) return;
    setForm({ code: text, rules: next });
    write(text);
  };
  const broken = read?.code === code && !read.info;
  const why = read?.code === code ? read.info?.why : null;
  // One that the sliders can't show opens as code.
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (why && !asked) change({ view: "code" });
  }, [why, asked]);

  const name = nameIn(code);
  const nameText = useCheckedText(name, LIMITS.name, (next) => write(renamed(code, next)), true);
  const counted = pictured && rules && pictured.rules.length === rules.rules.length ? counts : null;
  const dirty = !kept || unsaved(draft);
  const save = () => {
    const r = saveDraft();
    setState({ text: r.ok ? (read?.mistakes.length ? t("Saved, with its mistake. It shows on the map once that's fixed.") : t("Saved.")) : t(SAVE_WORDS[r.why]), bad: !r.ok, code });
  };
  const said = state && (state.bad || state.code === code) ? state : null;
  const problem = loop?.problem;
  const none = !!counts && counts.every((n) => !n);
  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 space-y-3 p-3 pt-2">
        <div className="flex items-center gap-1">
          <button type="button" onClick={closeDraft} className={cn(LINKISH, "mr-auto")}>
            <ArrowLeft className="size-3.5" aria-hidden />
            {t("All layers")}
          </button>
          <IconButton size="sm" label={t("Undo")} aria-disabled={!undo} className={OFF} onClick={undo}>
            <Undo2 className="size-4" aria-hidden />
          </IconButton>
          <IconButton size="sm" label={t("Redo")} aria-disabled={!redo} className={OFF} onClick={redo}>
            <Redo2 className="size-4" aria-hidden />
          </IconButton>
        </div>
        <label className="block">
          <span className="label">{t("Name")}</span>
          <input
            ref={nameField}
            {...nameText.props}
            value={nameText.text}
            disabled={!name}
            placeholder={name ? undefined : t("The name is in the code's first line.")}
            aria-describedby={`${id}-name`}
            className={cn(INPUT, "mt-1 w-full text-[13px] disabled:opacity-60")}
          />
          <span id={`${id}-name`} className="mt-1 block text-[11.5px] leading-snug text-nogo empty:hidden">
            {nameText.problem ? t(TEXT_WORDS[nameText.problem]) : ""}
          </span>
        </label>
        <div className="border-b border-line">
          <Tabs
            ariaLabel={t("How to change this layer")}
            items={[
              { value: "sliders", label: t("Sliders") },
              { value: "code", label: t("Stormy code") },
            ]}
            value={draft.view}
            onChange={(view) => {
              setAsked(true);
              change({ view });
            }}
          />
        </div>
        {draft.view === "sliders" ? (
          rules ? (
            <>
              {form?.code !== code && read?.info?.loses && <p className={NOTE}>{t("This code has notes in places that the sliders can't keep. They go when you change something here.")}</p>}
              <RulesForm rules={rules} counts={counted} onChange={writeRules} />
              {tooLong && (
                <p role="alert" className="text-[12px] text-nogo">
                  {t("This is as long as a layer can be.")}
                </p>
              )}
            </>
          ) : broken || why ? (
            <div className={cn(BOX, "space-y-2")}>
              <p>{why ? t(WHY_WORDS[why]) : t("There's a mistake in this layer's code.")}</p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  onClick={() => {
                    change({ view: "code" });
                    requestAnimationFrame(() => editor.current?.focus());
                  }}
                >
                  {t("Open the code")}
                </Button>
                {!why && good != null && (
                  <Button size="sm" variant="ghost" onClick={() => write(good)}>
                    {t("Go back to the last code that worked")}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className={NOTE}>{t("Loading")}</p>
          )
        ) : (
          <>
            {why && <p className={NOTE}>{t(WHY_WORDS[why])}</p>}
            <CodeEditor ref={editor} code={code} read={read} good={good} shown={draft.on} onChange={write} />
          </>
        )}
      </div>
      <div className="sticky bottom-0 z-10 space-y-1.5 border-t border-line bg-surface-1 px-3 py-2">
        <div aria-live="polite" className={cn(NOTE, "empty:hidden")}>
          {problem ? t(PROBLEM_WORDS[problem]) : none && !broken ? t("None of its colors fit anything in this scan.") : ""}
          {still && !problem && <p>{t("The storm's motion comes from the storm cells, a storm vector you draw, or the panel's settings.")}</p>}
        </div>
        <PanelPicker panes={panes} value={draft.pane} onChange={(pane) => change({ pane, on: true })} />
        {sharing && !broken && <ShareLayer code={code} onClose={() => setSharing(false)} />}
        <div className="flex flex-wrap items-center gap-x-1.5">
          <Button size="sm" variant="primary" aria-disabled={!dirty} className="aria-disabled:cursor-default aria-disabled:opacity-40" onClick={dirty ? save : undefined}>
            {t("Save")}
          </Button>
          <Button size="sm" disabled={broken} aria-expanded={sharing && !broken} onClick={() => setSharing(!sharing)}>
            <Link2 className="size-4" aria-hidden />
            {t("Share")}
          </Button>
          <div className="ml-auto">
            <Toggle label={t("On the map")} checked={draft.on} onChange={(on) => change({ on })} />
          </div>
        </div>
        <p role="status" className={cn("text-[11.5px] leading-snug", said?.bad ? "text-nogo" : "text-ink-2")}>
          {said ? said.text : dirty ? t("Not saved yet") : ""}
        </p>
      </div>
    </div>
  );
}
