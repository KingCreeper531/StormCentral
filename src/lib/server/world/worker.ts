/**
 * The process that loads and reads other countries' warnings (built by scripts/build-world-worker.mjs). Whatever a file
 * does to it, the app goes on: keep.ts stops it when it takes too long or too much memory, and starts another.
 */
import { sourceOf } from "../../world/sources";
import { answered, type Answered, type Asked } from "./answered";
import { gather, newMemory, type Memory } from "./gather";
import { keptLists } from "./kept-lists";

const memories = new Map<string, Memory>();
let lists: ReturnType<typeof keptLists> | undefined;

async function answer({ source: id, now, dir, kept }: Asked): Promise<Answered> {
  if (dir) lists ??= keptLists(dir);
  if (kept) return lists?.of(id, now) ?? { source: id, failed: "none kept" };
  const source = sourceOf(id)!;
  let memory = memories.get(id);
  if (!memory) memories.set(id, (memory = newMemory()));
  try {
    const got = answered(id, await gather(source, memory, now));
    lists?.got(got, now);
    const unkept = lists?.trouble();
    return unkept ? { ...got, unkept } : got;
  } catch (err) {
    return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" };
  }
}

process.on("message", async (asked: Asked) => process.send?.(await answer(asked)));
// The app is gone, or has given up on this one.
process.on("disconnect", () => process.exit());
