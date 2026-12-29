import type { OpeningModel } from "@/hooks/use-opening";
import { arrivingWords, type StormWords } from "../opening";

/** The storm the page has a time for, for the sentence about the radar. */
export interface PageStorm extends StormWords {
  /** What its turning means, from its line: whoever listens gets that half too, not only the word that frightens. */
  turns?: string;
}

/** The one that leads, or else the first that arrives and only has its line in the storm tracking, with that line's time and words: a storm before what is only rain or snow. One that passes isn't on its way here. */
export function pageStorm({ opening: { storm }, tracks, place, say }: Pick<OpeningModel, "opening" | "tracks" | "place" | "say">): PageStorm | null {
  const leads = storm && !storm.passes ? storm : null;
  const line = leads ? leads.storm && tracks.find((l) => l.storm.id === leads.storm!.id) : (tracks.find((l) => "arrivesAt" in l.storm && !l.storm.echo) ?? tracks.find((l) => "arrivesAt" in l.storm));
  // Under an official warning a turning one doesn't lead, and its line calls it a rotating storm.
  const words = line && "arrivesAt" in line.storm && (!leads || line.kind === "rotation") ? arrivingWords(line.storm, place, say) : leads;
  return words && line?.plain.risk ? { ...words, turns: line.plain.risk } : words;
}
