import { after } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { type PostedDto } from "@/lib/community";
import { MAX_IMAGE_BYTES } from "@/lib/community-more";
import { isGenericPlace, isMeasuredPlace } from "@/lib/spotter-rank";
import { conditionsSchema, firstIssue, postSchema } from "@/lib/community-schemas";
import { mayAlert } from "@/lib/report-check";
import { placeNameAt } from "@/lib/server/reverse-geocode";
import { readForm } from "@/lib/server/body";
import { cleanPlace, quoted, review } from "@/lib/server/automod";
import { createPost, listPosts, storedPosition } from "@/lib/server/community-repo";
import { forbidden, sameOrigin, suspended, tooMany, unauthorized } from "@/lib/server/guard";
import { imageSize, sniffImage, stripMetadata } from "@/lib/server/image";
import { maybeSyncNwsConfirmations } from "@/lib/server/nws-sync";
import { rateLimit } from "@/lib/server/rate-limit";
import { feedQuery, postsForVisitors } from "@/lib/server/shared-posts";
import { checkNewPost, maybeRecheckReports } from "@/lib/server/report-check";
import { badRequest } from "@/lib/server/respond";

const noStore = { "Cache-Control": "private, no-store" };
/** The photo plus room for the text fields and the weather snapshot. */
const MAX_POST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;

/**
 * (Most visitors who aren't signed in get theirs from lib/server/visitors.ts.)
 *
 * GET /api/posts?sort=latest|nearby|top|bbox&lat&lon&radiusKm&bbox=w,s,e,n&hours&cursor&user
 */
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const viewer = await getSessionUser();
  const q = feedQuery(sp);
  if (typeof q === "string") return badRequest(q);
  // Now and then, after answering: match recent reports to the NWS's storm reports, and look again at what nothing backed up yet.
  after(maybeSyncNwsConfirmations);
  after(maybeRecheckReports);
  const feed = viewer ? await listPosts(q, viewer.id, viewer.moderator) : await postsForVisitors(q);
  // The Android app's background check notifies about every severe report it is given: it gets the ones people may be told about.
  if (q.sort === "nearby" && req.headers.get("user-agent")?.startsWith("StormCentral/")) feed.posts = feed.posts.filter((p) => mayAlert(p, Date.now()));
  return Response.json(feed, { headers: noStore });
}

/** POST /api/posts (multipart/form-data) */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser({ refresh: true });
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  const rl = await rateLimit(`post:${user.id}`, 10, 15 * 60_000);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const form = await readForm(req, MAX_POST_BYTES, "Image is too large (max 2.5 MB)");
  if (form instanceof Response) return form;
  if (!form) return badRequest("Expected multipart form data");
  const parsed = postSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
  if (!parsed.success) return badRequest(firstIssue(parsed.error));

  let conditions = null;
  const rawConditions = form.get("conditions");
  if (typeof rawConditions === "string" && rawConditions) {
    try {
      const c = conditionsSchema.safeParse(JSON.parse(rawConditions));
      if (c.success) conditions = c.data;
    } catch {
      /* ignore malformed snapshot */
    }
  }

  let image = null;
  const file = form.get("image");
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_IMAGE_BYTES) return badRequest("Image is too large (max 2.5 MB)");
    const raw = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImage(raw);
    if (!mime) return badRequest("Only JPEG, PNG or WebP images are accepted");
    let bytes: Uint8Array;
    try {
      bytes = stripMetadata(raw, mime);
    } catch {
      return badRequest("Image file appears to be corrupt");
    }
    const size = imageSize(bytes, mime);
    image = { bytes, mime, width: size?.width ?? null, height: size?.height ?? null };
  }

  const { mping, ...post } = parsed.data;
  const at = storedPosition(post.lat, post.lon, post.precise);
  // A GPS fix without a town name ("My location") gets one from the coordinates.
  const given = isGenericPlace(post.place) || isMeasuredPlace(post.place ?? "") ? undefined : cleanPlace(post.place);
  const [checked, place] = await Promise.all([
    review(user, { type: "post", body: post.body, category: post.category, ...at }),
    given ?? placeNameAt(post.lat, post.lon).then((name) => name ?? undefined),
  ]);
  if (checked.refused) return Response.json({ error: checked.refused, reason: checked.reason }, { status: 400, headers: noStore });
  const id = await createPost({ userId: user.id, ...post, body: checked.text, place, conditions, image, hold: checked.hold, flag: checked.flag });
  // After answering: compared with the radar and the rest, then sent on to mPING, at the same rounded position everyone else
  // sees. Not to mPING while it waits for a moderator, or for somebody to confirm what doesn't fit the radar.
  after(() => checkNewPost(id, { mping: checked.hold ? null : mping }));
  const posted: PostedDto = {
    id,
    held: checked.hold?.reason,
    found: quoted(checked.hold),
    removed: checked.removed.length ? checked.removed : undefined,
    danger: checked.danger || undefined,
  };
  return Response.json(posted, { status: 201, headers: noStore });
}
