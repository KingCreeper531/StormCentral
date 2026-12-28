"use client";

import { Search, X } from "lucide-react";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { findLayers, type LayerFor } from "@/lib/radar/layers-search";
import { IconButton } from "../ui/button";
import { FoundContext, type Hits } from "../ui/found";
import Link from "../ui/link";

/** How long after the last letter the count is told. */
const TELL_MS = 500;

/**
 * The search above the map's layers. What fits stays, with its own switch, under the heading it always has; the rest
 * steps aside (ui/found.tsx) until the field is empty again.
 */
export function LayersSearch({ here, children }: { here: ReadonlySet<LayerFor>; children: React.ReactNode }) {
  const t = useT();
  const id = useId();
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const rows = useRef<HTMLDivElement>(null);
  // The letters show at once; the rows may follow.
  const asked = useDeferredValue(q).trim();
  const hits = useMemo<Hits | null>(() => {
    if (!asked) return null;
    const found = findLayers(asked, t, here);
    return { rows: new Set(found.map((e) => e.label)), groups: new Set(found.map((e) => t(e.group))) };
  }, [asked, t, here]);
  const count = hits ? t.plural(hits.rows.size, "1 layer or setting found", "{n} layers and settings found") : "";
  const [told, setTold] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setTold(count), count ? TELL_MS : 0);
    return () => clearTimeout(timer);
  }, [count]);
  const clear = () => {
    setQ("");
    input.current?.focus();
  };
  return (
    <>
      <div role="search" className="relative mb-4">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
        <input
          ref={input}
          // A phone's panel opens all the way for it: the keyboard takes the lower half (radar-phone.tsx).
          data-needs-room=""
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
            } else if (e.key === "ArrowDown" && hits?.rows.size) {
              e.preventDefault();
              rows.current?.querySelector<HTMLElement>("button:enabled, input:enabled, select:enabled, a")?.focus();
            } else if (e.key === "Enter" && !e.nativeEvent.isComposing) input.current?.blur();
          }}
          aria-label={t("Search layers")}
          aria-controls={id}
          placeholder={t("Search layers")}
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
      {hits?.rows.size === 0 && (
        <div>
          <p className="text-sm break-words text-ink">{t("No layer matches “{term}”.", { term: asked })}</p>
          <p className="label mt-1">
            {t("Units, alerts and the app's look are in Settings.")}{" "}
            <Link href="/settings" className="inline-flex items-center text-accent hover:underline pointer-coarse:min-h-11">
              {t("Open Settings")}
            </Link>
          </p>
        </div>
      )}
      <div ref={rows} id={id} data-searched={hits ? "" : undefined} className="group/layers">
        <FoundContext value={hits}>{children}</FoundContext>
      </div>
    </>
  );
}
