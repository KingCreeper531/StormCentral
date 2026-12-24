"use client";

import { Check, Palette } from "lucide-react";
import type { ThemeAddon } from "@/lib/addons/manifest";
import { useT } from "@/lib/i18n/use-t";
import { cn } from "@/lib/utils";
import { useAddonsStore } from "@/store/addons-store";
import { TEXT_LINK } from "../ui/button";

/** Four colour chips that preview a theme. */
export function Swatch({ theme, className }: { theme: Pick<ThemeAddon, "colors" | "base">; className?: string }) {
  const c = theme.colors;
  const fallback = theme.base === "light" ? ["#f3f4f6", "#ffffff", "#111316", "#2563d4"] : ["#000000", "#0e0f11", "#ececed", "#5b9cf6"];
  const chips = [c.canvas ?? fallback[0], c["surface-1"] ?? fallback[1], c.ink ?? fallback[2], c.accent ?? fallback[3]];
  return (
    <span className={cn("inline-flex overflow-hidden rounded-[4px] border border-line", className)} aria-hidden>
      {chips.map((bg, i) => (
        <span key={i} className="h-5 w-3" style={{ background: bg }} />
      ))}
    </span>
  );
}

/** Appearance tab: pick a custom theme (or none). */
export function ThemePicker({ onBrowse }: { onBrowse: () => void }) {
  const themes = useAddonsStore((s) => s.themes);
  const active = useAddonsStore((s) => s.activeTheme);
  const setActive = useAddonsStore((s) => s.setActiveTheme);
  const t = useT();
  const option = (id: string | null, label: string, swatch: React.ReactNode) => (
    <button
      key={id ?? "none"}
      type="button"
      role="radio"
      aria-checked={active === id}
      onClick={() => setActive(id)}
      className={cn(
        "flex min-h-11 items-center gap-2.5 rounded-[var(--radius-control)] border px-3 py-2 text-left text-[0.8125rem] transition-colors",
        active === id ? "border-accent bg-surface-2 text-ink" : "border-line text-ink-2 hover:border-line-strong",
      )}
    >
      {swatch}
      <span className="min-w-0 flex-1 font-medium break-words">{label}</span>
      {active === id && <Check className="size-4 shrink-0 text-accent" aria-hidden />}
    </button>
  );
  return (
    <div>
      <div role="radiogroup" aria-label={t("Color theme")} className="grid gap-2 sm:grid-cols-2">
        {option(null, "Storm Central", <Palette className="size-4 text-ink-2" aria-hidden />)}
        {themes.map((th) => option(th.id, th.name, <Swatch theme={th} />))}
      </div>
      <button type="button" onClick={onBrowse} className={cn(TEXT_LINK, "mt-1")}>
        {t("Get themes from GitHub")}
      </button>
    </div>
  );
}
