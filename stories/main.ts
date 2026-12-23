/**
 * Storm Central's daily weather stories: gather the day's data (collect.ts),
 * have Claude Haiku write the stories (write.ts), drop any that fail the fact
 * check (check.ts), give the rest their maps (illustrate.ts), and add them to
 * the published file (publish.ts) with the Weather Service's own picture
 * stories. Also writes a readable Markdown copy of the run for the log.
 *
 *   ANTHROPIC_API_KEY   the Claude API key
 *   STORIES_FILE        the published stories.json to add to (created when missing; default stories/out/stories.json)
 *   STORIES_PICTURES    the folder with its pictures (default pictures/ beside it)
 *   STORIES_OUT_DIR     where to write this run's <date>.json and <date>.md (default stories/out)
 *   STORIES_MODEL       another model (default claude-haiku-5-5)
 *   STORIES_SCHEDULE    the schedule GitHub started this run by, if one did: nothing happens when those stories are out already
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { briefingNumbers, ungrounded } from "./check";
import { collectBriefing, type Briefing } from "./collect";
import { withPictures, type Tools } from "./illustrate";
import { looker } from "./look";
import { alreadyOut } from "./on-time";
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

/** How long one server gets to answer. */
const ONE_REQUEST = 30_000;
const tools = (folder: string): Tools => ({
  open: openStudio,
  get: (stop) => (url) => fetch(url, { headers: { "User-Agent": "StormCentral/stories (github.com/KingCreeper531/StormCentral)" }, signal: AbortSignal.any([stop, AbortSignal.timeout(ONE_REQUEST)]) }),
  look: (stop) => looker(stop),
  save: (name, bytes) => writeFileSync(join(folder, name), bytes),
});

async function main() {
  const outDir = process.env.STORIES_OUT_DIR || "stories/out";
  const file = process.env.STORIES_FILE || join(outDir, "stories.json");
  const previous: StoriesFile = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as StoriesFile) : { updated: "", stories: [] };
  if (process.env.STORIES_SCHEDULE && alreadyOut(previous.updated, process.env.STORIES_SCHEDULE, Date.now())) {
    console.log(`These stories came out at ${previous.updated}. Nothing to do.`);
    return;
  }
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
  const folder = process.env.STORIES_PICTURES || join(dirname(file), "pictures");
  mkdirSync(folder, { recursive: true });
  const { stories: published, offices } = await withPictures(written, briefing, tools(folder));
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${date}.json`), JSON.stringify({ day: briefing.day, model: STORY_MODEL, stories: published, rejected: rejected.length, briefing }, null, 1));
  writeFileSync(join(outDir, `${date}.md`), toMarkdown(briefing, published, rejected));
  console.log(`${published.length} stories written, ${published.filter((s) => s.pictures).length} with pictures, ${rejected.length} rejected; ${offices.length} from Weather Service offices.`);

  const merged = mergeStories(previous, published, offices);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(merged, null, 1)}\n`);
  const used = picturesUsed(merged);
  for (const name of readdirSync(folder)) if (name.endsWith(".webp") && !used.has(name)) rmSync(join(folder, name));
  console.log(`${file}: ${merged.stories.length} stories (${merged.stories.length - previous.stories.length >= 0 ? "+" : ""}${merged.stories.length - previous.stories.length}).`);
}

main().then(
  // Everything is written: a request or a browser that is still busy must not keep the job from publishing it.
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
