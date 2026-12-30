import { SOURCES } from "@v/world/sources"; console.log(JSON.stringify(SOURCES.filter((x) => x.compared).map((x) => [x.id, x.feed])));process.exit(0);
