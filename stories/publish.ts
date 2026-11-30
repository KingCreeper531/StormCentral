/**
 * The published stories file (stories.json on the stories-data branch, which
 * the app and the website read): the last week's stories, newest first. A new
 * run's stories are added unless they repeat one from the last REPEAT_HOURS.
 */
import { sameStory } from "../src/lib/feeds/news";
import type { Story } from "./write";

export interface PublishedStory extends Omit<Story, "sources"> {
  id: string;
  published: string;
  sourceLinks: { name: string; url: string }[];
}

export interface StoriesFile {
  updated: string;
  stories: PublishedStory[];
}

export const KEEP_DAYS = 7;
export const MAX_STORIES = 60;
/** A story like one published this recently is the same news (the morning and evening runs overlap). */
export const REPEAT_HOURS = 18;

export function mergeStories(previous: PublishedStory[], fresh: PublishedStory[], now = Date.now()): StoriesFile {
  const recent = previous.filter((s) => now - Date.parse(s.published) < KEEP_DAYS * 86_400_000);
  const added = fresh.filter(
    (s) => !recent.some((p) => p.id === s.id || (now - Date.parse(p.published) < REPEAT_HOURS * 3_600_000 && sameStory(p.headline, s.headline))),
  );
  const stories = [...added, ...recent].sort((a, b) => b.published.localeCompare(a.published) || b.importance - a.importance).slice(0, MAX_STORIES);
  return { updated: new Date(now).toISOString(), stories };
}
