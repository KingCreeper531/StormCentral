"use client";

import { useEffect } from "react";
import type { OpeningModel } from "@/hooks/use-opening";
import { useT } from "@/lib/i18n/use-t";
import { foremost } from "@/lib/world/order";
import type { Translator } from "@/lib/i18n/core";
import type { WorldSourceNow } from "@/lib/world/answers";
import type { WorldWarning } from "@/lib/world/types";
import { leadsWith, tellsText, whenOf } from "@/lib/world/words";
import { putAbroadBar, type AbroadBar } from "../shell/abroad-bar";
import { alreadyOn, isOld, leadWords, useHere } from "./here";

/**
 * A warning whose own service says that lives are in danger, in a bar's few words: its name and level, until when, and what
 * holds already where it's still to come. Not a word of ours on what to do, and its level's color only as a stripe.
 */
export function abroadBar(here: readonly WorldWarning[], sources: readonly WorldSourceNow[], now: number, t: Translator): AbroadBar | null {
  const { first: lead, holds } = foremost(here, now, true);
  const source = sources.find((s) => s.id === lead?.source);
  if (!lead || !source) return null;
  const from = sources.find((s) => s.id === holds?.source);
  const title = leadWords(lead, source, t);
  const { lang, own } = leadsWith(lead, source, t);
  const second = holds && from && alreadyOn(holds, from, null, t);
  const say = (...said: (string | false | undefined)[]) => said.filter(Boolean).join(". ");
  const when = whenOf(lead, source.zone, now, t);
  const age = isOld(source.tells, now) && tellsText(source, now, t).replace(/\.$/, "");
  const words = say(when, second, age);
  // Radar's panel names the one that holds, where there is one (`WorldPeek`): then that is what can be left out here.
  const parts = second ? { name: `${second}.`, until: say(when, age), panel: leadWords({ ...holds, maybeWithdrawn: undefined }, from, t) } : { name: title, until: words };
  return { id: lead.id, level: null, title, words, parts, name: title, stripe: lead.level?.color, ends: lead.ends, ...(own && { lang }) };
}

/** Shows nothing: tells the bars (shell/abroad-bar) for as long as it's there. */
export function AbroadLead({ model }: { model: OpeningModel }) {
  const t = useT();
  const { now, here, sources } = useHere(model.opening.kind === "unknown");
  const bar = abroadBar(here, sources, now, t);
  useEffect(() => putAbroadBar(bar));
  useEffect(() => () => putAbroadBar(null), []);
  return null;
}
