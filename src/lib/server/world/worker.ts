/**
 * The process that loads and reads other countries' warnings (built by scripts/build-world-worker.mjs). Whatever a file
 * does to it, the app goes on: keep.ts stops it when it takes too long or too much memory, and starts another.
 */
import { sourceOf } from "../../world/sources";
import { answered, type Answered, type Asked } from "./answered";
import { gather, newMemory, type Memory } from "./gather";

const memories = new Map<string, Memory>();

async function answer({ source: id, now }: Asked): Promise<Answered> {
  const source = sourceOf(id)!;
  let memory = memories.get(id);
  if (!memory) memories.set(id, (memory = newMemory()));
  try {
    return answered(id, await gather(source, memory, now));
  } catch (err) {
    return { source: id, failed: err instanceof Error ? err.message.slice(0, 200) : "?" };
  }
}

process.on("message", async (asked: Asked) => process.send?.(await answer(asked)));
// The app is gone, or has given up on this one.
process.on("disconnect", () => process.exit());
