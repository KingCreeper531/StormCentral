import "server-only";
import { MAX_VIEW_POSTS, type FeedResponse, type PostDto } from "../community";
import { cached } from "../feeds/cache";
import type { BBox } from "../geo";
import { boxOf, cursorAfter, listPosts, PAGE, within, type FeedQuery } from "./community-repo";

const SHARED_MS = 10_000;
/** If the database fails, the last answer stands in for this long. */
const STALE = { staleMs: 60_000 };

/** The radar map asks for the last six hours. */
const RECENT_HOURS = 6;
const RECENT_MAX = 3_000;
const EVERYWHERE: BBox = { west: -180, south: -90, east: 180, north: 90 };

const recent = () => cached("posts:recent", SHARED_MS, () => listPosts({ sort: "bbox", bbox: EVERYWHERE, hours: RECENT_HOURS, limit: RECENT_MAX }, null), STALE);

const inBox = (b: BBox) => (p: PostDto) => p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;

/** The answer from the latest reports everywhere, or null when it may take older ones as well. */
export function fromRecent(q: FeedQuery, newest: readonly PostDto[], now = Date.now()): FeedResponse | null {
  if (q.sort === "bbox") {
    if (q.hours > RECENT_HOURS) return null;
    const posts = newest.filter((p) => p.createdAt >= now - q.hours * 3_600_000 && inBox(q.bbox)(p)).slice(0, MAX_VIEW_POSTS);
    return posts.length === MAX_VIEW_POSTS || newest.length < RECENT_MAX ? { posts, nextCursor: null } : null;
  }
  if (q.sort !== "nearby" || q.cursor) return null;
  const page = newest.filter(inBox(boxOf(q)));
  if (page.length <= PAGE) return null;
  return { posts: within(page.slice(0, PAGE), q), nextCursor: cursorAfter(page[PAGE - 1]!) };
}

/**
 * Reports for whoever isn't signed in. They all see the same ones, so for ten seconds they share one look into the
 * database: on a storm day that is most of the visitors, each with three or four questions, and hardly two about the same
 * place. The latest reports are kept as one list for that. (Who is signed in always gets their own: confirmations,
 * blocks, what is held.)
 */
export async function postsForVisitors(q: FeedQuery): Promise<FeedResponse> {
  const quick = q.sort === "bbox" || q.sort === "nearby" ? fromRecent(q, (await recent()).posts) : null;
  if (quick) return quick;
  const feed = await cached(`posts:${JSON.stringify(q)}`, SHARED_MS, () => listPosts(q, null), STALE);
  return { ...feed }; // the caller may leave some out
}

/** What `/api/posts?…` asks for, or what's wrong with it. */
export function feedQuery(sp: URLSearchParams): FeedQuery | string {
  const sort = sp.get("sort") ?? "latest";
  if (sort === "nearby") {
    const lat = Number(sp.get("lat"));
    const lon = Number(sp.get("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return "lat/lon required";
    return { sort, origin: { lat, lon }, radiusKm: Math.min(500, Math.max(5, Number(sp.get("radiusKm")) || 150)), cursor: sp.get("cursor") };
  }
  if (sort === "top") return { sort, hours: Math.min(168, Math.max(1, Number(sp.get("hours")) || 24)) };
  if (sort === "bbox") {
    const [west, south, east, north] = (sp.get("bbox") ?? "").split(",").map(Number);
    if (![west, south, east, north].every(Number.isFinite)) return "bbox=w,s,e,n required";
    return { sort, bbox: { west: west!, south: south!, east: east!, north: north! }, hours: Math.min(24, Math.max(1, Number(sp.get("hours")) || 6)) };
  }
  const username = sp.get("user");
  return username ? { sort: "user", username, cursor: sp.get("cursor") } : { sort: "latest", cursor: sp.get("cursor") };
}
