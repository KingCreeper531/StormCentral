import type { OpeningModel } from "@/hooks/use-opening";
import { arrivingWords, type StormWords } from "../opening";

/** The storm the page has a time for, for the sentence about the radar: with the page's own words for it. */
export interface PageStorm extends StormWords {
  /** That it turns, when its title doesn't say so. */
  turns?: string;
}

/** The one that arrives and leads, or else the first that arrives and only has its line in the storm tracking. One that passes isn't on its way here. */
export function pageStorm({ opening: { storm }, tracks, place, say }: Pick<OpeningModel, "opening" | "tracks" | "place" | "say">): PageStorm | null {
  if (storm && !storm.passes) {
    const line = storm.storm && tracks.find((l) => l.storm.id === storm.storm!.id);
    // Under an official warning it doesn't lead, and its line calls it a rotating storm.
    if (line?.kind === "rotation" && "arrivesAt" in line.storm) return arrivingWords(line.storm, place, say);
    return line?.plain.risk ? { ...storm, turns: line.plain.risk } : storm;
  }
  for (const { storm: s } of tracks) if ("arrivesAt" in s) return arrivingWords(s, place, say);
  return null;
}
