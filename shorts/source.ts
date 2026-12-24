/**
 * Fetching the Shorts' source data, or reading it from saved fixtures
 * (SHORTS_FIXTURES), and saving what was fetched (SHORTS_SAVE) to make them.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { HttpError, isTransient } from "../src/lib/api/http-error";
import type { KindContext } from "./video";

export const USER_AGENT = "StormCentralBot/1.0 (github.com/KingCreeper531/StormCentral)";

/** Seconds to wait before the second and the third try. */
const WAITS = [5, 20];

/** `run`, up to three times while its reason may pass (a dropped connection, a timeout, a busy server): one lost packet would cost the day's video. */
export async function threeTries<T>(what: string, run: () => Promise<T>, waits: readonly number[] = WAITS): Promise<T> {
  for (let i = 0; ; i++)
    try {
      return await run();
    } catch (err) {
      const why = err instanceof Error ? [err.message, err.cause instanceof Error ? err.cause.message : ""].filter(Boolean).join(": ") : String(err);
      const wait = waits[i];
      if (wait === undefined || !isTransient(err)) throw new Error(err instanceof HttpError ? why : `${what}: ${why}`, { cause: err });
      console.log(`${what}: ${why}. Trying again in ${wait} seconds.`);
      await new Promise((done) => setTimeout(done, wait * 1000));
    }
}

/** `url` as JSON, or the fixture `name` when testing; saved as `name` with SHORTS_SAVE. */
export async function getJson<T>(ctx: KindContext, name: string, url: string): Promise<T> {
  if (ctx.fixtures) return JSON.parse(readFileSync(join(ctx.fixtures, name), "utf8")) as T;
  const json = await threeTries(url, async () => {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/geo+json, application/json" }, signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new HttpError(`${url}: ${res.status}`, res.status, url);
    return (await res.json()) as T;
  });
  saveJson(ctx, name, json);
  return json;
}

export function saveJson(ctx: KindContext, name: string, json: unknown) {
  if (!ctx.save) return;
  mkdirSync(ctx.save, { recursive: true });
  writeFileSync(join(ctx.save, name), JSON.stringify(json));
}

export const readVendor = (file: string) => JSON.parse(readFileSync(join("shorts/vendor", file), "utf8")) as unknown;
