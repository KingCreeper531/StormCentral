"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { useFormat } from "@/hooks/use-format";
import { useWorldWords } from "@/hooks/use-world-warnings";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import type { WorldSourceNow } from "@/lib/world/answers";
import type { WorldWarning } from "@/lib/world/types";
import { areaOf, asksOf, bestLang, issuedOf, levelOf, titleOf, whenOf } from "@/lib/world/words";
import { NO_LEVEL } from "../map/layers/world-warnings-style";

/** "Deutsch", "English": a language by its own name. */
function languageName(lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "language" }).of(lang) ?? lang;
  } catch {
    return lang;
  }
}

/** Another country's warning: in our words from its codes, and one tap away in the issuer's own. */
export function WorldWarningItem({ warning: w, source, now }: { warning: WorldWarning; source: WorldSourceNow; now: number }) {
  const t = useT();
  const fmt = useFormat();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const id = useId();
  const words = useWorldWords(open ? w.id : null);
  const langs = Object.keys(w.names);
  const lang = picked ?? bestLang(langs, t);
  const text = words.data?.words.find((x) => x.lang === lang);
  const level = levelOf(w, t);
  const name = lang ? w.names[lang] : undefined;
  const asks = asksOf(w, t);
  return (
    <article className="py-2">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className="mt-1 size-3 shrink-0 rounded-[3px] border border-black/40" style={{ background: w.level?.color ?? NO_LEVEL }} />
        <div className="min-w-0 flex-1 text-[0.875rem] leading-[1.1875rem] text-ink-2">
          <h3 className="font-semibold break-words text-ink">
            {source.ownTitle && name ? <span lang={lang}>{name}</span> : titleOf(w, t)}
            {level && ` · ${level}`}
          </h3>
          {name && !source.ownTitle && (
            <p lang={lang} dir="auto" className="break-words">
              {name}
            </p>
          )}
          <p className="tabular">{whenOf(w, source.zone, now, t)}</p>
          {w.maybeWithdrawn && <p className="font-semibold text-ink">{t("It may have been withdrawn. Check with {issuer}.", { issuer: source.issuer })}</p>}
          {w.above != null && <p className="font-semibold text-ink">{t("Only above {height}.", { height: fmt.height(w.above) })}</p>}
          {asks && <p>{asks}</p>}
          <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="-ml-1 inline-flex min-h-8 items-center gap-1 rounded px-1 font-medium text-accent hover:underline pointer-coarse:min-h-11">
            {t("The issuer's own text")}
            <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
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
            </div>
          ) : (
            <p role="status">{words.isError ? t("The issuer's text couldn't be loaded.") : t("Loading")}</p>
          )}
          {langs.length === 1 && lang && lang !== "und" && <p lang={lang}>{languageName(lang)}</p>}
          <p>
            {issuedOf(w, source.issuer, source.zone, now, t)} {areaOf(w, source.issuer, t)}
            {w.area?.lacking && ` ${t("It also holds for places outside the shape.")}`}
          </p>
          <SourceCredit source={source} />
        </div>
      )}
    </article>
  );
}

const LINK = "underline underline-offset-2 hover:text-ink";
/** The credit its terms want, and the way to the issuer's own page. */
export function SourceCredit({ source }: { source: WorldSourceNow }) {
  const t = useT();
  return (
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
        {t("Its own page")}
      </a>
    </p>
  );
}
