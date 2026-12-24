"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { ownPlaces } from "@/lib/place-search/client";
import { cn } from "@/lib/utils";
import { Told } from "../ui/told";

export interface DrivePlace {
  name: string;
  lat: number;
  lon: number;
}

export const FIELD = "h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-line bg-surface-2 px-3 text-base text-ink outline-none focus:border-accent";

/**
 * A place by its name, from our own list only: where somebody drives is no other service's business, so nobody else is
 * asked when ours doesn't know it, as the place search does.
 */
export function PlaceField({ label, value, near, onChange }: { label: string; value: DrivePlace | null; near: { lat: number; lon: number }; onChange: (p: DrivePlace | null) => void }) {
  const t = useT();
  const id = useId();
  const [text, setText] = useState<string | null>(null);
  const [term, setTerm] = useState("");
  const [cursor, setCursor] = useState(0);
  const typed = (text ?? "").trim();
  useEffect(() => {
    const timer = setTimeout(() => setTerm(typed), 150);
    return () => clearTimeout(timer);
  }, [typed]);
  const found = useQuery({
    queryKey: ["drive-place", term.toLowerCase()],
    queryFn: async ({ signal }) => (await ownPlaces(term, near, signal)).filter((p) => p.countryCode === "US"),
    enabled: term.length >= 2,
    staleTime: 60_000,
    gcTime: 60_000,
    // Never kept on the device: it's where somebody means to go.
    meta: { persist: false },
  });
  const open = text !== null && typed.length >= 2;
  const list = open && term === typed ? (found.data ?? []).slice(0, 6) : [];
  const status = !open || term !== typed ? null : found.isError ? t("The search didn't work just now. Check your connection and try again.") : found.data?.length === 0 ? t("No places match “{q}”.", { q: typed }) : list.length ? t.plural(list.length, "{n} place found", "{n} places found") : null;
  const pick = (p: (typeof list)[number] | undefined) => {
    if (!p) return;
    onChange({ name: [p.name, p.region].filter(Boolean).join(", "), lat: p.lat, lon: p.lon });
    setText(null);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") setCursor((c) => Math.min(list.length - 1, c + 1));
    else if (e.key === "ArrowUp") setCursor((c) => Math.max(0, c - 1));
    else if (e.key === "Enter" && open) pick(list[cursor]);
    else if (e.key === "Escape" && text !== null) setText(null);
    else return;
    e.preventDefault();
  };
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        className={FIELD}
        role="combobox"
        aria-expanded={list.length > 0}
        aria-controls={`${id}-list`}
        aria-activedescendant={list[cursor] ? `${id}-${cursor}` : undefined}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={t("Town or ZIP code")}
        value={text ?? value?.name ?? ""}
        onChange={(e) => {
          setText(e.target.value);
          setCursor(0);
          if (value) onChange(null);
        }}
        onKeyDown={onKeyDown}
      />
      <Told>{status}</Told>
      {open && status && !list.length && <p className="mt-1.5 text-sm text-ink-2">{status}</p>}
      <ul id={`${id}-list`} role="listbox" aria-label={label} className={cn("mt-1 divide-y divide-line rounded-[var(--radius-control)] border border-line bg-surface-1", !list.length && "hidden")}>
        {list.map((p, i) => (
          <li
            key={p.id}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === cursor}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(p)}
            onMouseEnter={() => setCursor(i)}
            className={cn("flex min-h-11 cursor-pointer items-center px-3 py-1.5 text-sm break-words", i === cursor ? "bg-surface-2 text-ink" : "text-ink-2")}
          >
            <span>
              <span className="font-medium text-ink">{p.name}</span> {[p.beside && t("near {place}", { place: p.beside }), p.region].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
