import "server-only";
import type { FeedResponse } from "../community";
import { cached } from "../feeds/cache";
import { listPosts, type FeedQuery } from "./community-repo";

const SHARED_MS = 10_000;

/**
 * Reports for whoever isn't signed in. They all see the same ones, so for ten seconds they share one look into the
 * database: on a storm day that is most of the visitors, each with three or four of these. If the database fails, the last
 * answer stands in for a minute. (Who is signed in always gets their own: confirmations, blocks, what is held.)
 */
export async function postsForVisitors(q: FeedQuery): Promise<FeedResponse> {
  const feed = await cached(`posts:${JSON.stringify(q)}`, SHARED_MS, () => listPosts(q, null), { staleMs: 60_000 });
  return { ...feed }; // the caller may leave some out
}
