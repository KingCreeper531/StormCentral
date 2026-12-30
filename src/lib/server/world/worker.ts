/**
 * The process that loads and reads other countries' warnings (built by scripts/build-world-worker.mjs). Whatever a file
 * does to it, the app goes on: keep.ts stops it when it takes too long or too much memory, and starts another.
 */
import type { Asked } from "./answered";
import { reader } from "./reader";

const answer = reader();
process.on("message", async (asked: Asked) => process.send?.(await answer(asked)));
// The app is gone, or has given up on this one.
process.on("disconnect", () => {
  answer.end();
  process.exit();
});
