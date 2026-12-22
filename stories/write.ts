/**
 * The newsroom: Claude Haiku reads the day's briefing (collect.ts) and writes
 * the day's weather stories, as structured JSON. It may only use what's in the
 * briefing; check.ts then rejects any story with a number the data doesn't have.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { Briefing } from "./collect";

export const STORY_MODEL = process.env.STORIES_MODEL || "claude-haiku-5-5";

export const TOPICS = ["severe", "tropical", "winter", "flood", "wind", "heat", "fire", "outlook", "other"] as const;

const StorySchema = z.object({
  headline: z.string().describe("Specific and factual, at most 90 characters, sentence case, no clickbait, no exclamation marks."),
  dek: z.string().describe("One sentence under the headline that adds the most important detail."),
  topic: z.enum(TOPICS),
  region: z.string().describe('Where it is happening, e.g. "Southern California" or "the Ohio Valley"; "the U.S." for national stories.'),
  importance: z.number().int().describe("1 (minor) to 5 (life-threatening or historic)."),
  paragraphs: z.array(z.string()).describe("The story: 3 to 6 short paragraphs of plain text, most important first."),
  sources: z.array(z.string()).describe("The ids of the briefing sources the story uses."),
});

const OutputSchema = z.object({
  stories: z.array(StorySchema).describe("1 to 4 stories, the most important first."),
});

export type Story = z.infer<typeof StorySchema>;

const SYSTEM = `You are the weather reporter for Storm Central, a free weather app. Each day you get a briefing of official U.S. weather data, gathered from NOAA, the National Weather Service and other agencies, and you write the day's weather news stories from it.

Choose the stories: the 1 to 4 most newsworthy things in the briefing, ranked by how much they matter to people (danger to life and property first, then disruption, then interest). A threat on the way (a flash flood threat, a severe weather risk, a blizzard) usually matters more than a quiet statistic. Skip what isn't news: a quiet day can have a single story.

Write like a wire-service reporter: clear, calm, specific, in the past or present tense as fits. Lead with what is happening, where and when. Attribute forecasts and reports to the agency they came from ("the Storm Prediction Center said", "according to the National Weather Service"). Storm reports are preliminary; say so when you use them. Spell out state names. Use U.S. units.

Accuracy is everything:
- Use only facts that are in the briefing. Never add numbers, places, names, times, damage, injuries, deaths, quotes or history that the briefing doesn't contain.
- Write every number exactly as the briefing has it, with commas for thousands: "102,007 acres", never "about 100,000 acres". A story with a number that isn't in the briefing is thrown away.
- In "alerts", inEffectNow counts alerts already in effect and startingLater the ones issued ahead that haven't begun. Say "in effect" only of the first; the others were issued or "begin later".
- Don't speculate about climate change or compare with records unless the briefing says so.
- No advice beyond "follow your local National Weather Service office and local officials" when there is a threat to life.
- The briefing's "missing" list names data that couldn't be gathered today; don't write about those topics as if they were quiet.`;

/** Writes the day's stories from the briefing. Throws on a refusal or an unreadable reply. */
export async function writeStories(briefing: Briefing, client = new Anthropic()): Promise<Story[]> {
  const response = await client.messages.parse({
    model: STORY_MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    messages: [
      {
        role: "user",
        content: `Here is today's briefing (${briefing.day}). Write today's weather stories.\n\n<briefing>\n${JSON.stringify(briefing, null, 1)}\n</briefing>`,
      },
    ],
    output_config: { format: zodOutputFormat(OutputSchema) },
  });
  if (response.stop_reason === "refusal") throw new Error(`The model declined: ${response.stop_details?.explanation ?? "no reason given"}`);
  if (response.stop_reason === "max_tokens") throw new Error("The stories were cut off (max_tokens)");
  const out = response.parsed_output;
  if (!out) throw new Error("The reply wasn't readable as stories");
  console.log(`${STORY_MODEL}: ${response.usage.input_tokens} tokens in, ${response.usage.output_tokens} out.`);
  return out.stories;
}
