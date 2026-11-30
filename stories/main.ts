/**
 * Storm Central's daily weather stories: gather the day's data (collect.ts),
 * have Claude Haiku write the stories (write.ts), drop any that fail the fact
 * check (check.ts), and save them as JSON plus a readable Markdown copy.
 *
 *   ANTHROPIC_API_KEY   the Claude API key
 *   STORIES_OUT_DIR     where to write <date>.json and <date>.md (default stories/out)
 *   STORIES_MODEL       another model (default claude-haiku-5-5)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { briefingNumbers, ungrounded } from "./check";
import { collectBriefing, type Briefing } from "./collect";
import { STORY_MODEL, writeStories, type Story } from "./write";

export interface PublishedStory extends Story {
  id: string;
  published: string;
  sourceLinks: { name: string; url: string }[];
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);

export function toMarkdown(b: Briefing, stories: PublishedStory[], rejected: { story: Story; numbers: string[] }[]): string {
  const out = [`# Storm Central weather stories, ${b.day}`, "", `Written by ${STORY_MODEL} from official data gathered ${b.gathered}.`, ""];
  for (const s of stories) {
    out.push(`## ${s.headline}`, "", `*${s.dek}*`, "", `${s.region} · ${s.topic} · importance ${s.importance}/5`, "");
    for (const p of s.paragraphs) out.push(p, "");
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

async function main() {
  const outDir = process.env.STORIES_OUT_DIR || "stories/out";
  const briefing = await collectBriefing();
  console.log(`Briefing for ${briefing.day}: ${briefing.sources.map((s) => s.id).join(", ")}${briefing.missing.length ? `; missing ${briefing.missing.join("; ")}` : ""}.`);
  const stories = await writeStories(briefing);
  const known = briefingNumbers(briefing);
  const published: PublishedStory[] = [];
  const rejected: { story: Story; numbers: string[] }[] = [];
  const date = briefing.gathered.slice(0, 10);
  for (const s of stories) {
    const bad = ungrounded(s, known);
    if (bad.length) {
      rejected.push({ story: s, numbers: bad });
      console.warn(`Rejected "${s.headline}": ${bad.join(", ")} not in the data.`);
      continue;
    }
    published.push({
      ...s,
      id: `${date}-${slug(s.headline)}`,
      published: briefing.gathered,
      sourceLinks: s.sources.flatMap((id) => briefing.sources.filter((x) => x.id === id).map(({ name, url }) => ({ name, url }))),
    });
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `${date}.json`), JSON.stringify({ day: briefing.day, model: STORY_MODEL, stories: published, rejected: rejected.length, briefing }, null, 1));
  writeFileSync(join(outDir, `${date}.md`), toMarkdown(briefing, published, rejected));
  console.log(`${published.length} stories written, ${rejected.length} rejected.`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
