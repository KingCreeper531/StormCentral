import { reader } from "@branch/server/world/reader";
import { readFileSync } from "node:fs";
const east = readFileSync("src/lib/world/fixtures/is-snowstorm-update-allclear.xml");
const answer = reader(async (url: string) => ({ body: url.endsWith("/met") ? Buffer.from("<rss><channel><item><link>https://api.vedur.is/a</link></item></channel></rss>") : east, tag: null }));
process.on("message", async (asked: never) => process.send?.(await answer(asked)));
process.on("disconnect", () => process.exit());
