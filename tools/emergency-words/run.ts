import { createReadStream, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { normalizeAlert } from "@/lib/alerts";
import { readMessage } from "@/lib/server/push/news";
const [, , file, out] = process.argv;
const rows: string[] = ["id,page_to,page_ff,push_to,push_ff"];
for await (const line of createInterface({ input: createReadStream(file!) })) {
  const f = JSON.parse(line);
  const a = normalizeAlert(f), m = readMessage(f, Date.parse("2026-12-25T12:10:00Z"));
  const to = a.tags.includes("TORNADO EMERGENCY"), ff = a.tags.includes("FLASH FLOOD EMERGENCY");
  rows.push([f.id.slice(4), +to, +ff, +(m.a.tags.includes("TORNADO EMERGENCY") && !(m.named & 1)), +(m.a.tags.includes("FLASH FLOOD EMERGENCY") && !(m.named & 2))].join());
}
writeFileSync(out!, rows.join("\n") + "\n");
