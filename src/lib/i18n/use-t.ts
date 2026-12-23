"use client";

import { useSyncExternalStore } from "react";
import { useAppStore } from "@/store/app-store";
import { deviceLangs, resolveLang } from "./lang";
import { hasWords, translator, type Lang, type Translator } from "./core";
import { loadWords, onWords } from "./words";

const wanted = () => resolveLang(useAppStore.getState().language, deviceLangs());

/** The language shown now: the setting, or the device's for "auto", once its words are here. Outside React too. */
export function currentLang(): Lang {
  const lang = wanted();
  return hasWords(lang) ? lang : "en";
}

// However the setting changes: picked, or synced from another device.
useAppStore.subscribe((s, prev) => {
  if (s.language !== prev.language) void loadWords(wanted());
});

function subscribe(changed: () => void) {
  const stops = [useAppStore.subscribe(changed), onWords(changed)];
  return () => stops.forEach((stop) => stop());
}

/**
 * The language to render in. Server rendering and hydration use English, then
 * the client switches, so the markup always matches what the server sent.
 */
export function useLang(): Lang {
  return useSyncExternalStore(subscribe, currentLang, () => "en");
}

/** `const t = useT(); t("Settings")`, `t.plural(n, "{n} report", "{n} reports")`, `t.locale` for Intl. */
export function useT(): Translator {
  return translator(useLang());
}
