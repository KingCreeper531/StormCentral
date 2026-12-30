import { useNow } from "@/hooks/use-now";
import { TOO_OLD_MS, useWorldPlace } from "@/hooks/use-world-warnings";
import { nobodyWarns } from "@/lib/abroad-words";
import { isPast, trueTime } from "@/lib/feeds/true-time";
import type { Translator } from "@/lib/i18n/core";
import type { WorldSourceNow } from "@/lib/world/answers";
import type { CountryTells } from "@/lib/world/tells";
import type { WorldWarning } from "@/lib/world/types";
import { leadsWith, levelOf, titleOf, whenOf } from "@/lib/world/words";
import { useAppStore } from "@/store/app-store";

/** What holds at the place now or soon, as long as our server still says so. */
export function useHere(unanswered: boolean) {
  const now = useNow(60_000);
  const loc = useAppStore((s) => s.location);
  const { data, dataUpdatedAt } = useWorldPlace(loc, !unanswered || nobodyWarns(loc));
  const fresh = data && now - trueTime(dataUpdatedAt) <= TOO_OLD_MS ? data : undefined;
  return { now, here: (fresh?.warnings ?? []).filter((w) => !w.near && !w.somewhere && (!w.ends || !isPast(Date.parse(w.ends), now))), sources: fresh?.sources ?? [], data: fresh };
}

/** Under a graver one that is still to come: "Already in effect: Wind warning · Red level. Until 6 PM". Never that for one that may have been withdrawn. `now`: null for the name alone. */
export const alreadyOn = (w: WorldWarning, source: Pick<WorldSourceNow, "issuer" | "zone">, now: number | null, t: Translator) =>
  [t(w.maybeWithdrawn ? "Maybe withdrawn: {warning}" : "Already in effect: {warning}", { warning: [titleOf(w, t), levelOf(w, source.issuer, t)].filter(Boolean).join(" · ") }), now != null && whenOf(w, source.zone, now, t)].filter(Boolean).join(". ");

/** The name a line has room for: "Wind warning · Red level", or the issuer's own where that is the title; and the doubt, if there is one. */
export function leadWords(w: WorldWarning, source: Pick<WorldSourceNow, "issuer" | "ownTitle">, t: Translator): string {
  const { name, own } = leadsWith(w, source, t);
  const warning = [own ? name : titleOf(w, t), levelOf(w, source.issuer, t)].filter(Boolean).join(" · ");
  return w.maybeWithdrawn ? t("Maybe withdrawn: {warning}", { warning }) : warning;
}

/** While our server has just started, its lists from before are minutes old, and the next ones seconds away: then nothing is said, or it would flash there at every update of ours. */
const JUST_NOW_MS = 30 * 60_000;
/** Whether what is told from it has to say how old it is. */
export const isOld = (tells: CountryTells, now: number): tells is Extract<CountryTells, { is: "old" }> => tells.is === "old" && !(tells.looking && now - tells.asOf < JUST_NOW_MS);
