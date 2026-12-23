/**
 * The published stories file (stories.json on the stories-data branch, which
 * the app and the website read): the last week's stories, newest first. A new
 * run's stories are added unless they repeat one from the last REPEAT_HOURS.
 */
import { namesEvent, sameStory } from "../src/lib/feeds/news";
import type { StoredPicture } from "../src/lib/feeds/news-pictures";
import { STATE_NAMES } from "../shorts/narration";
import type { Briefing } from "./collect";
import { mergeOffices, type OfficeStory } from "./offices";
import type { Story } from "./write";

export interface PublishedStory extends Omit<Story, "sources"> {
  id: string;
  published: string;
  sourceLinks: { name: string; url: string }[];
  /** Maps kept with it (pictures.ts): the first at the top, the next in the text. Their files are on the stories-pictures branch. */
  pictures?: StoredPicture[];
  /** The storms and fires it is about, as the official data names them: "storm:Ida", "fire:River Fire:Utah" (src/lib/feeds/news.ts). */
  events?: string[];
}

export interface StoriesFile {
  updated: string;
  stories: PublishedStory[];
  /** The National Weather Service's own picture stories (offices.ts). */
  offices?: OfficeStory[];
}

export const KEEP_DAYS = 7;
export const MAX_STORIES = 60;
/** A story like one published this recently is the same news (the morning and evening runs overlap). */
export const REPEAT_HOURS = 18;

/** The storms and fires in the briefing that the story's headline or first line names. */
export function eventsOf(story: Pick<Story, "headline" | "dek">, b: Pick<Briefing, "tropical" | "wildfires">): string[] {
  const text = `${story.headline} ${story.dek}`;
  // "Hurricane Ida" and "Tropical Storm Ida" are both Ida.
  const storms = (b.tropical ?? []).map((t) => `storm:${t.name.replace(/^.*\b(hurricane|typhoon|cyclone|storm|depression)\s+/i, "")}`);
  const fires = (b.wildfires ?? []).filter((f) => f.state in STATE_NAMES).map((f) => `fire:${f.name}:${STATE_NAMES[f.state]}`);
  const says = (words: string | undefined) => !!words && text.toLowerCase().includes(words.toLowerCase());
  const nameOf = (e: string) => e.split(":")[1]!;
  // Two fires may share a name: then it's the one whose state the story says.
  const only = (e: string) => fires.filter((f) => nameOf(f) === nameOf(e)).length === 1 || says(e.split(":")[2]);
  return [...storms.filter((e) => namesEvent(text, e)), ...fires.filter((e) => says(nameOf(e)) && only(e))];
}

export function mergeStories(before: Partial<StoriesFile>, fresh: PublishedStory[], offices: OfficeStory[] = [], now = Date.now()): StoriesFile {
  const recent = (before.stories ?? []).filter((s) => now - Date.parse(s.published) < KEEP_DAYS * 86_400_000);
  const added = fresh.filter(
    (s) => !recent.some((p) => p.id === s.id || (now - Date.parse(p.published) < REPEAT_HOURS * 3_600_000 && sameStory(p.headline, s.headline))),
  );
  const stories = [...added, ...recent].sort((a, b) => b.published.localeCompare(a.published) || b.importance - a.importance).slice(0, MAX_STORIES);
  return { updated: new Date(now).toISOString(), stories, offices: mergeOffices(before.offices ?? [], offices, now) };
}

/** The picture files the published stories use. Every other one can go. */
export const picturesUsed = (file: StoriesFile): Set<string> =>
  new Set([...file.stories.flatMap((s) => s.pictures ?? []), ...(file.offices ?? []).flatMap((o) => o.picture ?? [])].flatMap((p) => ["large", "medium", "small"].map((size) => `${p.file}-${size}.webp`)));
