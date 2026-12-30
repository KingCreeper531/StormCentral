import { staying } from "@branch/server/world/stay";
import { speaksOf } from "@branch/world/cap";
import { sourceOf } from "@branch/world/sources";
const NOW = Date.parse("2026-12-29T23:30:00Z");
const w = (id: string, sent: number) => ({ warning: { id: `de:${id}`, source: "de", danger: "wind", level: null, severity: "Minor", urgency: "Immediate", certainty: "Likely", asks: [], sent: new Date(sent).toISOString(), begins: null, ends: new Date(NOW + 9e6).toISOString(), where: Array.from({ length: 200 }, (_, i) => `Gemeinde Nummer ${i}`), area: null, names: {}, url: null }, exact: [], words: [] });
for (const [n, m] of [[300, 300], [900, 900], [3000, 2000]] as const) {
  const before = { out: Array.from({ length: n }, (_, i) => w(`old-${i}`, NOW - 9e6)), at: NOW - 3e5, stayed: {}, trail: null };
  const messages = Array.from({ length: m }, (_, i) => { const x = w(`new-${i}`, NOW - 1e6); x.warning.where = [...x.warning.where.slice(0, 199), `other ${i}`]; return { id: `new-${i}`, status: "Actual", type: "Update", sent: NOW - 1e6, about: [`unseen-${i}`], subject: "", speaks: [speaksOf(x.warning as never)], until: null, warnings: [x] }; });
  const t = performance.now();
  const got = staying(before as never, NOW, sourceOf("de")!, { out: [], messages: messages as never, gone: new Map(), doubted: new Map(), at: NOW, named: new Map([["x", NOW]]), gaps: ["x"] });
  console.log(n, "warnings we had,", m, "new messages:", Math.round(performance.now() - t), "ms, stay", got.out.length);
}
