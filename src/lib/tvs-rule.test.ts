import { expect, it } from "vitest";
import file from "./__fixtures__/tvs-cases.json";
import { decide, look, toRing, type Around, type Held, type RuleTvs } from "./tvs-rule";

// The ten cases that came with the rule, as they are: made up, with radars "AAA" and "BBB" in the year 2031.
type Ring = [number, number][];
interface Step {
  now: string;
  scans: { radar: string; lat: number; lon: number; scan: string }[];
  warnings: Ring[] | null;
  fileTime: string | null;
  file: { product: string; features: object[] } | null;
  tvs: (Omit<RuleTvs, "scan"> & { scan: string })[];
  expect: Record<string, boolean>;
  restart?: boolean;
  note?: string;
}
const cases = file.cases as unknown as (Step & { name: string; because?: string; steps?: Step[] })[];

const ready = (c: Step) => ({
  list: c.tvs.map((t): RuleTvs => ({ ...t, scan: Date.parse(t.scan) })),
  around: {
    now: Date.parse(c.now),
    scans: c.scans.map((s) => ({ ...s, scan: Date.parse(s.scan) })),
    warned: (at) => (c.warnings ? c.warnings.some((ring) => toRing(at, ring) === 0) : null),
    file: c.file,
    fileTime: c.fileTime == null ? null : Date.parse(c.fileTime),
  } satisfies Around as Around,
});

it("has all ten cases", () => expect(cases).toHaveLength(10));

it.each(cases.map((c) => [c.name, c] as const))("%s", (_, c) => {
  let held: Held[] | null = [];
  for (const step of c.steps ?? [c]) {
    const { list, around } = ready(step);
    const r = decide(list, around, step.restart ? null : held);
    held = r.held;
    expect(Object.fromEntries(r.answers.map((a) => [a.id, a.lighter])), step.note ?? c.because).toEqual(step.expect);
  }
});

it("leaves the triangle strong whatever can't be read", () => {
  const { list, around } = ready(cases[0]!);
  const { product, features } = cases[0]!.file!;
  const [storm] = features;
  expect(look(list[0]!, around).lighter).toBe(true);
  const bad = [null, undefined, {}, "", { product, features: [] }, ...[{}, { ...storm, models: {} }, { ...storm, models: { probtor: { PROB: "" } } }, { ...storm, geometry: null }].map((f) => ({ product, features: [f] })), { product: "ProbSevere 4.0", features: [storm] }];
  for (const f of bad) expect(look(list[0]!, { ...around, file: f }).lighter).toBe(false);
  for (const fileTime of [null, NaN]) expect(look(list[0]!, { ...around, fileTime }).lighter).toBe(false);
  expect(look({ ...list[0]!, rangeKm: null }, around).lighter).toBe(false);
});
