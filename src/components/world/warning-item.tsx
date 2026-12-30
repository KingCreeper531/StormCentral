"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useWorldWords } from "@/hooks/use-world-warnings";
import { useT } from "@/lib/i18n/use-t";
import { textShown, useAskedText } from "@/lib/open-warnings";
import { cn } from "@/lib/utils";
import type { WorldSourceNow } from "@/lib/world/answers";
import type { IssuerWords, WorldWarning } from "@/lib/world/types";
import { aboutOf, areaOf, asksOf, bestLang, issuedOf, leadsWith, levelOf, titleOf, whenOf } from "@/lib/world/words";
import { NO_LEVEL } from "../map/layers/world-warnings-style";

/** "Deutsch", "English": a language by its own name. */
function languageName(lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "language" }).of(lang) ?? lang;
  } catch {
    return lang;
  }
}

/** Where the issuer has only names in the reader's language: its sentence in its own, marked as that, and not one of ours in its place. */
export function OwnSentence({ words }: { words: readonly IssuerWords[] }) {
  const t = useT();
  const own = words.find((w) => !w.partial);
  if (!own?.description) return null;
  return (
    <div lang={t.locale} dir="auto" className="mt-1.5">
      <p className="text-[0.8125rem] text-ink-2">{t("The issuer's own text, in {language}:", { language: new Intl.DisplayNames([t.locale], { type: "language" }).of(own.lang) ?? own.lang })}</p>
      <p lang={own.lang} dir="auto" className="text-[0.90625rem] leading-[1.3125rem] break-words whitespace-pre-line">
        {own.description}
      </p>
    </div>
  );
}

/** Another country's warning: in our words from its codes, and one tap away in the issuer's own. */
export function WorldWarningItem({ warning: w, near, places, source, now }: { warning: WorldWarning; near?: boolean; /** Always says where: nothing else on the page does. */ places?: boolean; source: WorldSourceNow; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const id = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const asked = useAskedText() === w.id;
  useEffect(() => {
    if (!asked) return;
    // Once the panel is there to scroll.
    const frame = requestAnimationFrame(() => {
      setOpen(true);
      toggle.current?.focus({ preventScroll: true });
      toggle.current?.closest("article")?.scrollIntoView();
      textShown();
    });
    return () => cancelAnimationFrame(frame);
  }, [asked]);
  const words = useWorldWords(open ? w.id : null);
  const langs = Object.keys(w.names);
  const lang = picked ?? bestLang(langs, t);
  const text = words.data?.words.find((x) => x.lang === lang);
  const level = levelOf(w, source.issuer, t);
  const { lang: nameLang, name, own } = leadsWith(w, source, t);
  const asks = asksOf(w, now, t);
  return (
    <article data-abroad-lead={w.leads && w.id} className="scroll-mt-[var(--stuck,0px)] py-2">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="mt-1 size-3 shrink-0 rounded-[3px] border border-ink/60" style={{ background: w.level?.color ?? NO_LEVEL }} />
        <div className="min-w-0 flex-1 text-[0.875rem] leading-[1.1875rem] break-words text-ink-2">
          <h3 lang={own ? nameLang : undefined} dir="auto" className="font-semibold text-ink">
            {own ? name : titleOf(w, t)}
          </h3>
          {level && <p className="font-medium text-ink">{level}</p>}
          {own ? (
            // (Whose it is stands with its time.)
            !source.ownTitle && w.danger !== "other" && <p>{aboutOf(w, t)}</p>
          ) : (
            name && (
              <p lang={nameLang} dir="auto">
                {name}
              </p>
            )
          )}
          {/* Beside the place, not in it: then where. Never a town's hundred neighbors. */}
          {places && w.where.length > 0 && <p>{w.where.slice(0, 60).join(", ")}</p>}
          {near && !places && w.where.length > 0 && w.where.length <= 3 && <p>{w.where.join(", ")}</p>}
          <p className="tabular">{whenOf(w, source.zone, now, t)}</p>
          <p className="tabular text-ink-3">{issuedOf(w, source.issuer, source.zone, now, t)}</p>
          {w.maybeWithdrawn && <p className="font-semibold text-ink">{t("It may have been withdrawn. Until you know, act as if it's on. Check with {issuer}.", { issuer: source.issuer })}</p>}
          {w.above != null && <p className="font-semibold text-ink">{t("Only above {height}.", { height: fmt.height(w.above) })}</p>}
          {w.area?.lacking && <p className="font-semibold text-ink">{t("It also holds for places outside the shape.")}</p>}
          {asks && <p>{asks}</p>}
          <button ref={toggle} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="-ml-1 inline-flex min-h-8 items-center rounded px-1 text-left font-medium text-accent hover:underline pointer-coarse:min-h-11">
            {/* The arrow goes along with the last word: in the largest letters there's no room beside them all. */}
            <span className="min-w-0">
              {t("The issuer's own text")} <ChevronDown className={cn("inline size-4 align-[-0.1875rem] transition-transform", open && "rotate-180")} aria-hidden />
            </span>
          </button>
        </div>
      </div>
      {open && (
        <div id={id} className="mt-1 ml-[1.375rem] space-y-2 text-[0.8125rem] leading-[1.1875rem] text-ink-2">
          {langs.length > 1 && (
            <div role="group" aria-label={t("Language")} className="flex flex-wrap gap-1.5">
              {langs.map((l) => (
                <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setPicked(l)} className={cn("h-7 rounded-full border px-2.5 pointer-coarse:h-11", l === lang ? "border-line-strong bg-surface-3 text-ink" : "border-line text-ink-3 hover:text-ink")}>
                  {languageName(l)}
                </button>
              ))}
            </div>
          )}
          {text ? (
            <div lang={text.lang} dir="auto" className="space-y-1.5 break-words whitespace-pre-line text-ink">
              {text.headline && <p className="font-semibold">{text.headline}</p>}
              <p>{text.description}</p>
              {text.instruction && <p>{text.instruction}</p>}
              {text.partial && <OwnSentence words={words.data!.words} />}
            </div>
          ) : (
            <p role="status">{words.isError ? t("The issuer's text couldn't be loaded.") : t("Loading")}</p>
          )}
          {langs.length === 1 && lang && lang !== "und" && <p lang={lang}>{languageName(lang)}</p>}
          <p>
            {areaOf(w, source.issuer, t)}
          </p>
          <SourceCredit source={source} />
        </div>
      )}
    </article>
  );
}

const LINK = "underline underline-offset-2 hover:text-ink";
/** The credit its terms want, and the way to the issuer's own page. `lists`: where it stands for the source, not for a warning. */
export function SourceCredit({ source, lists }: { source: WorldSourceNow; lists?: boolean }) {
  const t = useT();
  const credit = (
    <p className="text-xs text-ink-3">
      {source.credit},{" "}
      {source.license.url ? (
        <a href={source.license.url} target="_blank" rel="noopener noreferrer" className={LINK}>
          {source.license.name}
        </a>
      ) : (
        source.license.name
      )}
      {". "}
      <a href={source.page} target="_blank" rel="noopener noreferrer" className={LINK}>
        {t("{issuer}'s page", { issuer: source.issuer })}
      </a>
    </p>
  );
  if (!source.notice) return credit;
  return (
    <>
      {/* In its own words, and no smaller than the warnings: so its terms want it. */}
      <p lang={source.notice.lang} className="text-sm text-ink-2">
        {lists ? source.notice.lists : source.notice.beside}
      </p>
      {credit}
    </>
  );
}
