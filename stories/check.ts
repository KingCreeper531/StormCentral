/**
 * The fact check: a story may only contain numbers that are in the briefing it
 * was written from. A model that invents "300,000 without power" or "winds of
 * 80 mph" fails here, and the story isn't published.
 */
import type { Briefing } from "./collect";
import type { Story } from "./write";

/** Numbers in text, commas removed: "102,007 acres and 2.7 inches" → ["102007", "2.7"]. */
export const numbersIn = (text: string) => [...text.replace(/(\d),(?=\d{3}\b)/g, "$1").matchAll(/\d+(?:\.\d+)?/g)].map((m) => m[0]);

/** Every number the briefing contains (its JSON, so also dates, times and counts). */
export function briefingNumbers(b: Briefing): Set<string> {
  const set = new Set(numbersIn(JSON.stringify(b)));
  // Times in the data are UTC and ISO; a story may name the day of the month and the year it's about.
  for (const n of numbersIn(b.day)) set.add(n);
  return set;
}

/** The numbers in a story that aren't in the briefing (empty: it passes). Numbers up to 10 are allowed: "one of 3 stories", "2 days". */
export function ungrounded(story: Story, known: Set<string>): string[] {
  const text = [story.headline, story.dek, ...story.paragraphs].join(" ");
  return [...new Set(numbersIn(text))].filter((n) => !known.has(n) && !(Number(n) <= 10 && Number.isInteger(Number(n))));
}
