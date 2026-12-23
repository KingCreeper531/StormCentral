"use client";

import { useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n/use-t";
import { readLayer } from "@/lib/pro/layers/client";
import { loadMistakeWords, type MistakeWords } from "@/lib/pro/layers/mistakes";
import type { LayerInfo, Mistake } from "@/lib/pro/layers/model";

export interface LayerRead {
  /** What was read: the code from a moment ago while a newer one is on its way. */
  code: string;
  info: LayerInfo | null;
  mistakes: Mistake[];
  /** It couldn't be read at all (the compiler didn't load, or the code was too much for it). */
  failed: boolean;
}

/**
 * What a layer's code says, kept up while it changes: one reading at a time,
 * always of the newest code, so a slider that moves is followed as fast as
 * this computer can.
 */
export function useLayerCode(code: string): LayerRead | null {
  const [read, setRead] = useState<LayerRead | null>(null);
  const work = useRef({ wanted: code, busy: false, on: true });
  useEffect(() => {
    const w = work.current;
    w.wanted = code;
    if (w.busy) return;
    w.busy = true;
    void (async () => {
      for (let now: string | null = null; w.on && now !== w.wanted; ) {
        now = w.wanted;
        const r = await readLayer(now).catch(() => null);
        if (w.on) setRead({ code: now, info: r?.info ?? null, mistakes: r?.mistakes ?? [], failed: !r || !!r.stopped });
      }
      w.busy = false;
    })();
  }, [code]);
  useEffect(() => {
    const w = work.current;
    w.on = true;
    return () => void (w.on = false);
  }, []);
  return read;
}

/** Turns mistakes into the page's language. English until the other words are here. */
export function useMistakeWords(wanted: boolean): MistakeWords {
  const { lang } = useT();
  const [words, setWords] = useState<{ lang: string; say: MistakeWords } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let on = true;
    void loadMistakeWords(lang).then(
      (say) => on && setWords({ lang, say }),
      () => {},
    );
    return () => void (on = false);
  }, [lang, wanted]);
  return words?.lang === lang ? words.say : same;
}
const same: MistakeWords = (text) => text;
