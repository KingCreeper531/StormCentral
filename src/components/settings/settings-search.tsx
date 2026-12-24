"use client";

import { ChevronRight, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { findSettings, type SettingEntry, type SettingFor, type SettingsTab } from "@/lib/settings-search";
import { IconButton } from "../ui/button";

/** How long to look for a setting whose tab still has to be fetched, and for one whose heading is there already. */
const LOOK_MS = 8_000;
const LOOK_HERE_MS = 800;
const same = (a: string | null | undefined, b: string) => a?.trim() === b;
/** An element's own words, without those of the elements in it ("Terrain shading", not "Terrain shading 60%"). */
const ownWords = (e: Element) => [...e.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? n.textContent : "")).join("");

/** The setting on the page: the element with its words. Its heading when it isn't there now. */
function onPage(root: Element, entry: SettingEntry, t: (key: string) => string): HTMLElement | null {
  const heading = t(entry.section);
  const section = [...root.querySelectorAll<HTMLElement>("section, .page-section")].find((s) => same(s.querySelector("h2")?.textContent, heading));
  const label = t(entry.label);
  const within = section ?? root;
  if (section && label === heading) return section.querySelector<HTMLElement>("h2");
  return (
    [...within.querySelectorAll<HTMLElement>("label, span, p, button, a")].find((e) => same(ownWords(e), label)) ??
    [...within.querySelectorAll<HTMLElement>("[aria-label]")].find((e) => same(e.getAttribute("aria-label"), label)) ??
    null
  );
}

/** Goes to a setting once its tab is there: in the middle of the screen, lit up for a moment, with the focus on its switch or its choices. */
function goTo(root: () => Element | null, entry: SettingEntry, t: (key: string) => string) {
  const from = performance.now();
  const look = () => {
    const page = root();
    let at = page && onPage(page, entry, t);
    if (page && entry.behind && at && !at.checkVisibility()) {
      const opener = [...page.querySelectorAll("button")].find((b) => same(b.textContent, t(entry.behind!)));
      opener?.click();
      if (opener) return void requestAnimationFrame(look);
    }
    if (!at) {
      at = (page && [...page.querySelectorAll<HTMLElement>("h2")].find((h) => same(h.textContent, t(entry.section)))) ?? null;
      if (performance.now() - from < (at ? LOOK_HERE_MS : LOOK_MS)) return void setTimeout(look, 100);
      if (!at) return;
    }
    // The whole row: the words with what they switch.
    const row = at.matches("h2") ? at : (at.closest<HTMLElement>("label, [data-row]") ?? (at.matches("button, a, [role]") ? at : at.parentElement!));
    row.scrollIntoView({ block: at.matches("h2") ? "start" : "center" });
    const control = row.matches("button, a, input, select")
      ? row
      : (["[role=switch]:enabled", '[tabindex="0"]:not(:disabled)', "button:enabled:not([tabindex='-1']), input:enabled, select:enabled"].map((c) => row.querySelector<HTMLElement>(c)).find((c) => c) ?? row);
    if (control === row && !row.matches("button, a, input, select")) row.tabIndex = -1;
    control.focus({ preventScroll: true });
    row.dataset.found = "";
    setTimeout(() => delete row.dataset.found, 2_400);
  };
  requestAnimationFrame(look);
}

/** How long after the last letter the count is told. */
const TELL_MS = 500;

/** The search above the settings. While something is typed, what fits stands in place of the tabs. */
export function SettingsSearch({ here, onOpen, children }: { here: ReadonlySet<SettingFor>; onOpen: (tab: SettingsTab) => void; children: React.ReactNode }) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const asked = q.trim();
  const found = asked ? findSettings(asked, t, here) : [];
  // Told once the typing stops, not after every letter.
  const count = !asked ? "" : found.length === 1 ? t("1 setting found") : t("{n} settings found", { n: found.length });
  const [told, setTold] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTold(count), asked ? TELL_MS : 0);
    return () => clearTimeout(timer);
  }, [asked, count]);
  const tabs: Record<SettingsTab, string> = { general: t("General"), alerts: t("Alerts"), account: t("Account"), addons: t("Add-ons"), app: t("App") };
  const pick = (entry: SettingEntry) => {
    setQ("");
    onOpen(entry.tab);
    goTo(() => page.current, entry, t);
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
