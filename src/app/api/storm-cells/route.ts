import { stormCellsFeed } from "@/lib/feeds/storm-cells";
import type { SmallOnes } from "@/lib/feeds/tvs-look.browser";
import type { Feed } from "@/lib/feeds/types";
import { feedRoute } from "@/lib/server/feed-route";

/** For the apps, which make their own storm list: which of its rotations have a small triangle. */
const small: Feed<SmallOnes> = {
  path: stormCellsFeed.path,
  maxAge: stormCellsFeed.maxAge,
  async load(sp) {
    const { cells, updated } = await stormCellsFeed.load(sp);
    return { small: cells.flatMap((c) => (c.small ? [[c.id, c.lat, c.lon]] : [])), updated };
  },
};
const [list, ids] = [feedRoute(stormCellsFeed), feedRoute(small)];

/** GET /api/storm-cells — NEXRAD storm-cell attributes (hail, rotation, motion). `small`: only the ids and places of the small triangles. */
export const GET = (req: Request) => (new URL(req.url).searchParams.has("small") ? ids(req) : list(req));
