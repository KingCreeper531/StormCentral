"use client";

import { ChevronRight, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useSoon } from "@/hooks/use-soon";
import { useT } from "@/lib/i18n/use-t";
import type { SettingEntry, SettingFor, SettingsTab } from "@/lib/settings-search";
import { untilThere } from "@/lib/until-there";
import { IconButton } from "../ui/button";

/** How long after the last letter the count is told. */
const TELL_MS = 500;

type Code = typeof import("./find-setting");
/** The list of all settings with the words for them, and the way to one: for who goes to the search. */
const loadFinding = untilThere(() => import("./find-setting"));

/** The search above the settings. While something is typed, what fits stands in place of the tabs. */
export function SettingsSearch({ here, onOpen, children }: { here: ReadonlySet<SettingFor>; onOpen: (tab: SettingsTab) => void; children: React.ReactNode }) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const asked = q.trim();
  const [code, setCode] = useState<Code | null>(null);
  const [near, setNear] = useState(false);
  const wanted = useSoon() || near || !!asked;
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    void loadFinding().then((m) => on && setCode(m));
    return () => void (on = false);
  }, [wanted]);
  const found = (asked && code?.findSettings(asked, t, here)) || [];
  // Told once the typing stops, not after every letter.
  const count = !asked || !code ? "" : found.length === 1 ? t("1 setting found") : t("{n} settings found", { n: found.length });
  const [told, setTold] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTold(count), asked ? TELL_MS : 0);
    return () => clearTimeout(timer);
  }, [asked, count]);
  const tabs: Record<SettingsTab, string> = { general: t("General"), alerts: t("Alerts"), account: t("Account"), addons: t("Add-ons"), app: t("App") };
  const pick = (entry: SettingEntry) => {
    setQ("");
    onOpen(entry.tab);
    code?.goTo(() => page.current, entry, t);
  };
  const clear = () => {
    setQ("");
    input.current?.focus();
  };
  return (
    <>
      <div role="search" className="relative mb-3">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          ref={input}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setNear(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && q) {
              e.preventDefault();
              e.stopPropagation();
              setQ("");
            } else if (e.key === "Enter" && found[0] && !e.nativeEvent.isComposing) pick(found[0]);
            else if (e.key === "ArrowDown" && found.length) {
              e.preventDefault();
              list.current?.querySelector("button")?.focus();
            }
          }}
          aria-label={t("Search settings")}
          aria-controls={asked ? id : undefined}
          placeholder={t("Search settings")}
          className="h-11 w-full rounded-[var(--radius-control)] border border-line-strong bg-surface-1 pr-11 pl-9 text-base text-ink outline-none placeholder:text-ink-3 focus:border-accent md:text-sm"
        />
        {q && (
          <IconButton label={t("Clear the search")} onClick={clear} className="absolute top-1/2 right-0.5 -translate-y-1/2">
            <X className="size-4" aria-hidden />
          </IconButton>
        )}
      </div>
      <p role="status" className="sr-only">
        {told}
      </p>
      {asked ? (
        <div id={id} className="page-row border-t-0">
          {found.length ? (
            <ul
              ref={list}
              className="page-section divide-y divide-line py-0"
              onKeyDown={(e) => {
                if (e.key === "Escape") return clear();
                const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
                if (!step) return;
                e.preventDefault();
                const all = [...e.currentTarget.querySelectorAll("button")];
                const next = all.indexOf(document.activeElement as HTMLButtonElement) + step;
                if (next < 0) input.current?.focus();
                else all[next]?.focus();
              }}
            >
              {found.map((e) => (
                <li key={`${e.tab} ${e.section} ${e.label}`}>
                  <button type="button" onClick={() => pick(e)} className="flex min-h-12 w-full items-center justify-between gap-3 py-2 text-left text-ink hover:text-accent">
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold break-words">{t(e.label)}</span>
                      <span className="note block break-words">{e.section === e.label ? tabs[e.tab] : t("{tab}, {section}", { tab: tabs[e.tab], section: t(e.section) })}</span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-ink-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : !code ? (
            <p role="status" className="page-section text-sm text-ink-2">
              {t("Loading…")}
            </p>
          ) : (
            <div className="page-section">
              <p className="text-sm text-ink">{t("No setting matches “{term}”.", { term: asked })}</p>
              <p className="note mt-1">{t("What the radar map shows is chosen on the Radar page, under Layers.")}</p>
            </div>
          )}
        </div>
      ) : (
        <div ref={page}>{children}</div>
      )}
    </>
  );
}
