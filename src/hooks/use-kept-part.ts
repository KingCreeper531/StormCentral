"use client";

import { useEffect, useState } from "react";
import type { Translator } from "@/lib/i18n/core";
import { WORDS_AFTER_MS } from "@/lib/loading-words";
import { askAgain } from "@/lib/until-there";
import { useLasting } from "./use-lasting";
import { usePart } from "./use-part";

type Load<P> = () => Promise<React.ComponentType<P>>;

/**
 * Code that comes when it's wanted (`on`), for a part that has to say so while it isn't here. A load that fails is tried again until it's
 * there (at once when the layer is switched on anew), unless the server no longer has the file (`gone`). `failed` stays until then, not taken back for each new try.
 * `late`: it takes longer than usual.
 */
export function useKeptPart<P>(load: Load<P>, on: boolean, urgent = false) {
  const { Part, failed, gone, retry } = usePart(load, on);
  const [missing, setMissing] = useState(false);
  if (missing !== (on && !Part && (missing || failed))) setMissing(!missing);
  useEffect(() => {
    if (on) retry();
  }, [on, retry]);
  useEffect(() => {
    if (failed && !gone) return askAgain(retry, urgent);
  }, [failed, gone, retry, urgent]);
  const late = useLasting(on && !Part && !failed, WORDS_AFTER_MS);
  return { Part, failed: missing || failed, gone, late, retry };
}

/** What stands in the place of such a part, or null while it's only a moment: an empty place would read as "nothing here". `what`: its name, translated. */
export function meanwhile(t: Translator, { failed, gone, late }: { failed: boolean; gone: boolean; late: boolean }, what?: string): string | null {
  if (gone) return t("There's a new version of Storm Central. Reload the page to go on.");
  if (failed) return what ? t("{page} couldn't be loaded. Check your connection.", { page: what }) : t("This couldn't be loaded. Check your connection.");
  return late ? t("Loading…") : null;
}
