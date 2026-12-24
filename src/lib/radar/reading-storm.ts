import type { OpeningModel } from "@/hooks/use-opening";
import { arrivingWords, type StormWords } from "../opening";

/** The storm the page has a time for, for the sentence about the radar. */
export interface PageStorm extends StormWords {
  /** What its turning means, from its line: whoever listens gets that half too, not only the word that frightens. */
  turns?: string;
}

/** The one that leads, or else the first that arrives and only has its line in the storm tracking, with that line's time and words. One that passes isn't on its way here. */
export function pageStorm({ opening: { storm }, tracks, place, say }: Pick<OpeningModel, "opening" | "tracks" | "place" | "say">): PageStorm | null {
  if (storm && !storm.passes) return storm;
  for (const { storm: s, plain } of tracks) if ("arrivesAt" in s) return { ...arrivingWords(s, place, say), ...(plain.risk && { turns: plain.risk }) };
  return null;
}
