/**
 * What the app would show of a country now, to hold against the issuer's own page:
 *   npx esbuild research/world-warnings/look.ts --bundle --platform=node --format=esm --outfile=/tmp/look.mjs && node /tmp/look.mjs de
 */
import { writeFileSync } from "node:fs";
import { gather, newMemory } from "../../src/lib/server/world/gather";
import { SOURCES } from "../../src/lib/world/sources";

const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const save = process.argv.find((a) => a.startsWith("--save="))?.slice(7);
await Promise.all(
  SOURCES.filter((s) => !ids.length || ids.includes(s.id)).map(async (s) => {
    const began = performance.now();
    const got = await gather(s, newMemory(), Date.now()).catch((err: unknown) => err as Error);
    if (got instanceof Error) return console.log(`${s.id} FAILED ${got.message}`);
    const size = JSON.stringify(got.out).length;
    console.log(
      [`${s.id} ${got.out.length} in effect, unread ${got.read.unread}, undrawn ${got.read.undrawn}, newest ${got.read.newestAt && new Date(got.read.newestAt).toISOString()}, ${size} bytes, ${Math.round(performance.now() - began)} ms`,
        ...got.out.map(({ warning: w }) => `   ${w.level?.word ?? "-"} | ${w.danger} | ${Object.values(w.names).slice(0, 2).join(" / ")} | ${w.begins ?? w.sent} to ${w.ends ?? (w.endUnclear ? "unclear" : "no end")} | ${w.area ? `${w.area.geometry.type} ${JSON.stringify(w.area.geometry).length}` : "no shape"}${w.maybeWithdrawn ? " | maybe withdrawn" : ""}${w.above ? ` | above ${w.above}` : ""} | ${w.where.slice(0, 3).join("; ")}`)].join("\n"),
    );
    if (save) writeFileSync(`${save}/${s.id}.json`, JSON.stringify(got));
  }),
);
