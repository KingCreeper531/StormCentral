import type { OpeningModel } from "@/hooks/use-opening";
import { arrivingWords, type StormWords } from "../opening";

/** The storm the page has a time for, for the sentence about the radar: the one that leads, or else the first that arrives and only has its line in the storm tracking, with the line's time. One that passes isn't on its way here. */
export function pageStorm({ opening: { storm }, tracks, place, say }: Pick<OpeningModel, "opening" | "tracks" | "place" | "say">): StormWords | null {
  if (storm && !storm.passes) return storm;
  for (const { storm: s } of tracks) if ("arrivesAt" in s) return arrivingWords(s, place, say);
  return null;
}
