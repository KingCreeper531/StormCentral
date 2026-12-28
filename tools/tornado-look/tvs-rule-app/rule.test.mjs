/** node --test rule.test.mjs   (in an app: the same cases against its own version of the rule) */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { decide, look, toRing } from "./rule.mjs";

const { cases } = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const ms = (s) => Date.parse(s);

/** One step of a case as the rule wants it. */
const ready = (c) => ({
  list: c.tvs.map((t) => ({ ...t, scan: ms(t.scan) })),
  around: {
    now: ms(c.now),
    scans: c.scans.map((s) => ({ ...s, scan: ms(s.scan) })),
    warned: (at) => (c.warnings ? c.warnings.some((ring) => toRing(at, ring) === 0) : null),
    file: c.file,
    fileTime: ms(c.fileTime),
  },
});

for (const c of cases)
  test(c.name, () => {
    let held = [];
    for (const step of c.steps ?? [c]) {
      const { list, around } = ready(step);
      const r = decide(list, around, step.restart ? null : held);
      held = r.held;
      assert.deepEqual(Object.fromEntries(r.answers.map((a) => [a.id, a.lighter])), step.expect, step.note ?? c.because);
    }
  });

test("whatever can't be read leaves the triangle strong", () => {
  const { list, around } = ready(cases[0]);
  const [storm] = around.file.features;
  const { product } = around.file;
  const bad = [null, undefined, {}, "", { product, features: [] }, ...[{}, { ...storm, models: {} }, { ...storm, models: { probtor: { PROB: "" } } }, { ...storm, geometry: null }].map((f) => ({ product, features: [f] })), { product: "ProbSevere 4.0", features: [storm] }];
  for (const file of bad) assert.equal(look(list[0], { ...around, file }).lighter, false);
  assert.equal(look(list[0], { ...around, fileTime: null }).lighter, false);
  assert.equal(look(list[0], { ...around, fileTime: NaN }).lighter, false);
  assert.equal(look({ ...list[0], rangeKm: null }, around).lighter, false);
});
