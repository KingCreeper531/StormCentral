/**
 * Gives a run's stories their maps (pictures.ts) and adds the Weather Service's (offices.ts), within a fixed time.
 * Whatever goes wrong or isn't done by then is left out: the stories themselves always go out.
 */
import type { Briefing } from "./collect";
import type { Look } from "./look";
import { officeStories, type OfficeStory } from "./offices";
import { illustrator, type Get, type Save } from "./pictures";
import type { PublishedStory } from "./publish";
import type { Studio } from "./studio";

/** What it works with. `get` and `look` get the signal that the time is up, for every request they send. */
export interface Tools {
  open: () => Promise<Studio>;
  get: (stop: AbortSignal) => Get;
  look: (stop: AbortSignal) => Look;
  save: Save;
}

/** Pictures may take this long in all. */
export const PICTURE_TIME = 6 * 60_000;
const CLOSING = 10_000;
/** Wait before a server that failed is asked once more. */
const AGAIN = 3_000;

export async function withPictures(
  stories: readonly PublishedStory[],
  briefing: Briefing,
  tools: Tools,
  time = PICTURE_TIME,
  log: (line: string) => void = console.warn,
): Promise<{ stories: PublishedStory[]; offices: OfficeStory[] }> {
  const done = { stories: [...stories], offices: [] as OfficeStory[] };
  const { signal: stop, ...timeUp } = stopper(time);
  try {
    const studio = await tools.open();
    try {
      const get: Get = async (url) => {
        stop.throwIfAborted();
        const res = await tools.get(stop)(url);
        if (res.status < 500) return res;
        // The government's map servers fail now and then, and answer the next time.
        await new Promise((resolve) => setTimeout(resolve, AGAIN));
        stop.throwIfAborted();
        return tools.get(stop)(url);
      };
      const save: Save = (name, bytes) => {
        if (!stop.aborted) tools.save(name, bytes);
      };
      const work = async () => {
        const illustrate = illustrator(briefing, studio, get, save, log);
        for (const [i, story] of stories.entries()) {
          if (stop.aborted) return;
          done.stories[i] = await illustrate(story);
        }
        await officeStories({ get, studio, look: tools.look(stop), save, stop }, undefined, log, done.offices);
      };
      await Promise.race([work(), timeUp.reached]);
    } finally {
      // What is still being drawn when the time is up fails with it. A browser that won't close isn't waited for.
      await Promise.race([studio.close(), new Promise((resolve) => setTimeout(resolve, CLOSING))]);
    }
  } catch (err) {
    log(`Pictures: ${err instanceof Error ? err.message : err}`);
  } finally {
    timeUp.cancel();
  }
  if (stop.aborted) log(`Pictures: stopped after ${time / 60_000} minutes.`);
  // Copies: nothing that ends late changes them anymore.
  return { stories: [...done.stories], offices: [...done.offices] };
}

/** A signal that aborts after `ms`, and a promise for that moment. */
function stopper(ms: number) {
  const control = new AbortController();
  const timer = setTimeout(() => control.abort(new Error("the time for pictures is up")), ms);
  const reached = new Promise<void>((resolve) => control.signal.addEventListener("abort", () => resolve(), { once: true }));
  return { signal: control.signal, reached, cancel: () => clearTimeout(timer) };
}
