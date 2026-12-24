import { getSessionUser } from "@/lib/auth/session";
import { MIN_UPDATE_MS, parseStream, type ChasersResponse } from "@/lib/chasers";
import { positionSchema } from "@/lib/chasers-schema";
import { firstIssue } from "@/lib/community-schemas";
import { streamProblem } from "@/lib/server/automod";
import { readJson } from "@/lib/server/body";
import { listChasers, pruneChasers, stopSharing, upsertPosition } from "@/lib/server/chaser-repo";
import { forbidden, sameOrigin, suspended, tooMany, unauthorized } from "@/lib/server/guard";
import { rateLimit } from "@/lib/server/rate-limit";
import { badRequest } from "@/lib/server/respond";

const noStore = { "Cache-Control": "private, no-store" };
/** Stale and ended positions are deleted at most this often per server instance. */
const PRUNE_EVERY_MS = 5 * 60_000;
let lastPrune = 0;

/**
 * GET /api/chasers: spotters sharing their live position right now. Members
 * only, never cached: where someone is driving isn't for the public.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const now = Date.now();
  if (now - lastPrune > PRUNE_EVERY_MS) {
    lastPrune = now;
    await pruneChasers(now);
  }
  const body: ChasersResponse = { chasers: await listChasers(user.id, now) };
  return Response.json(body, { headers: noStore });
}

/** PUT /api/chasers (JSON, lib/chasers `positionSchema`): share or update my position. */
export async function PUT(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser();
  if (!user) return unauthorized();
  const blocked = suspended(user);
  if (blocked) return blocked;
  const rl = await rateLimit(`chaser:${user.id}`, 1, MIN_UPDATE_MS);
  if (!rl.ok) return tooMany(rl.retryAfterSec);

  const raw = await readJson(req);

  if (raw instanceof Response) return raw;
  const parsed = positionSchema.safeParse(raw);
  if (!parsed.success) return badRequest(firstIssue(parsed.error));
  const now = Date.now();
  if (parsed.data.until <= now) return badRequest("Sharing has already ended");
  if (parsed.data.stream && !parseStream(parsed.data.stream)) return badRequest("That isn't a YouTube channel or live video link");
  // The position goes on the map either way: people nearby count on it. A channel with a foul name doesn't.
  const problem = streamProblem(parsed.data.stream);
  const expiresAt = await upsertPosition(user.id, problem ? { ...parsed.data, stream: null } : parsed.data, now);
  return Response.json({ expiresAt, streamProblem: problem ?? undefined }, { headers: noStore });
}

/** DELETE /api/chasers: stop sharing; my position is deleted. */
export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return forbidden();
  const user = await getSessionUser();
  if (!user) return unauthorized();
  await stopSharing(user.id);
  return new Response(null, { status: 204, headers: noStore });
}
