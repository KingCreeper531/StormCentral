/**
 * Storm Central's daily weather stories: gather the day's data (collect.ts),
 * have Claude Haiku write the stories (write.ts), drop any that fail the fact
 * check (check.ts), give the rest their maps (pictures.ts), and add them to
 * the published file (publish.ts) with the Weather Service's own picture
 * stories (offices.ts). Also writes a readable Markdown copy of the run for
 * the log.
 *
 *   ANTHROPIC_API_KEY   the Claude API key
 *   STORIES_FILE        the published stories.json to add to (created when missing; default stories/out/stories.json);
 *                       the pictures go into pictures/ beside it
 *   STORIES_OUT_DIR     where to write this run's <date>.json and <date>.md (default stories/out)
 *   STORIES_MODEL       another model (default claude-haiku-5-5)
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { briefingNumbers, ungrounded } from "./check";
import { collectBriefing, type Briefing } from "./collect";
import { officeStories, type OfficeStory } from "./offices";
import { illustrator, type Get } from "./pictures";
import { eventsOf, mergeStories, picturesUsed, type PublishedStory, type StoriesFile } from "./publish";
import { openStudio } from "./studio";
import { STORY_MODEL, writeStories, type Story } from "./write";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);

export function toMarkdown(b: Briefing, stories: PublishedStory[], rejected: { story: Story; numbers: string[] }[]): string {
  const out = [`# Storm Central weather stories, ${b.day}`, ""];
  for (const s of stories) {
    out.push(`## ${s.headline}`, "", `*${s.dek}*`, "", `${s.region} · ${s.topic} · importance ${s.importance}/5`, "");
    for (const p of s.paragraphs) out.push(p, "");
    for (const p of s.pictures ?? []) out.push(`Picture: ${p.file} (${p.credit}, ${p.creditUrl})`, "");
    out.push(`Sources: ${s.sourceLinks.map((l) => `[${l.name}](${l.url})`).join(", ")}`, "", "---", "");
  }
  if (rejected.length) {
    out.push("## Rejected by the fact check", "");
    for (const r of rejected) out.push(`- "${r.story.headline}": numbers not in the data: ${r.numbers.join(", ")}`);
    out.push("");
  }
  if (b.missing.length) out.push(`Data that couldn't be gathered: ${b.missing.join("; ")}`, "");
  return out.join("\n");
}

const get: Get = (url) =>
  fetch(url, { headers: { "User-Agent": "StormCentral/stories (github.com/KingCreeper531/StormCentral)" }, signal: AbortSignal.timeout(30_000) });

/** Pictures may take this long in all; what isn't done by then is left out. */
const PICTURE_TIME = 6 * 60_000;

/** The stories with their maps, and the Weather Service's. Without pictures, for whatever reason, the stories still go out. */
async function withPictures(stories: PublishedStory[], briefing: Briefing, folder: string): Promise<{ stories: PublishedStory[]; offices: OfficeStory[] }> {
  mkdirSync(folder, { recursive: true });
  const save = (name: string, bytes: Uint8Array) => writeFileSync(join(folder, name), bytes);
  const done = { stories: [...stories], offices: [] as OfficeStory[] };
  const stop = new Promise<void>((resolve) => setTimeout(resolve, PICTURE_TIME).unref());
  try {
    const studio = await openStudio();
    const work = (async () => {
      const illustrate = illustrator(briefing, studio, get, save);
      for (const [i, story] of stories.entries()) done.stories[i] = await illustrate(story);
      done.offices = await officeStories(get, studio, save);
    })();
    try {
      await Promise.race([work, stop]);
    } finally {
      // What was still under way when the time ran out fails with it.
      await studio.close();
    }
  } catch (err) {
    console.warn(`Pictures: ${err instanceof Error ? err.message : err}`);
  }
  return { stories: [...done.stories], offices: done.offices };
}

async function main() {
  const outDir = process.env.STORIES_OUT_DIR || "stories/out";
  const briefing = await collectBriefing();
  console.log(`Briefing for ${briefing.day}: ${briefing.sources.map((s) => s.id).join(", ")}${briefing.missing.length ? `; missing ${briefing.missing.join("; ")}` : ""}.`);
  const stories = await writeStories(briefing);
  const known = briefingNumbers(briefing);
  const written: PublishedStory[] = [];
  const rejected: { story: Story; numbers: string[] }[] = [];
  const date = briefing.gathered.slice(0, 10);
  for (const s of stories) {
    const bad = ungrounded(s, known);
    if (bad.length) {
      rejected.push({ story: s, numbers: bad });
      console.warn(`Rejected "${s.headline}": ${bad.join(", ")} not in the data.`);
      continue;
    }
    const { sources, ...story } = s;
    const events = eventsOf(story, briefing);
    written.push({
      ...story,
      id: `${date}-${slug(s.headline)}`,
      published: briefing.gathered,
      sourceLinks: sources.flatMap((id) => briefing.sources.filter((x) => x.id === id).map(({ name, url }) => ({ name, url }))),
      ...(events.length > 0 && { events }),
    });
  }
  const file = process.env.STORIES_FILE || join(outDir, "stories.json");
  const folder = join(dirname(file), "pictures");
  const { stories: published, offices } = await withPictures(written, briefing, folder);
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${date}.json`), JSON.stringify({ day: briefing.day, model: STORY_MODEL, stories: published, rejected: rejected.length, briefing }, null, 1));
  writeFileSync(join(outDir, `${date}.md`), toMarkdown(briefing, published, rejected));
  console.log(`${published.length} stories written, ${published.filter((s) => s.pictures).length} with pictures, ${rejected.length} rejected; ${offices.length} from Weather Service offices.`);

  const previous: StoriesFile = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as StoriesFile) : { updated: "", stories: [] };
  const merged = mergeStories(previous, published, offices);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(merged, null, 1)}\n`);
  const used = picturesUsed(merged);
  for (const name of readdirSync(folder)) if (!used.has(name)) rmSync(join(folder, name));
  console.log(`${file}: ${merged.stories.length} stories (${merged.stories.length - previous.stories.length >= 0 ? "+" : ""}${merged.stories.length - previous.stories.length}).`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
