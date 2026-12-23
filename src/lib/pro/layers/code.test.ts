import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { codeOf, digits } from "./code";
import { openLayer } from "./compile";
import { hasBefore, LAYER_COLORS, READ_NAMES, readOf, type Condition, type How, type LayerColor, type LayerRules, type Op } from "./model";
import { READY_MADE } from "./ready-made";
import { random } from "../nexrad/test-sweeps";

const info = (code: string) => {
  const l = openLayer(code);
  if ("mistakes" in l) throw new Error(`${code}\n${l.mistakes.map((m) => `${m.line}: ${m.text} ${m.hint}`).join("\n")}`);
  return l.ready.info;
};

const DANGER: LayerRules = {
  name: "Danger spots",
  note: "",
  rules: [
    { color: "pink", label: "Rotation inside the storm", note: "", all: [{ read: "rotation", how: "now", op: ">", value: 0.4, unit: "number" }, { read: "rain", how: "now", op: ">", value: 30, unit: "dBZ" }] },
    { color: "orange", label: "Very heavy core, hail possible", note: "", all: [{ read: "rain", how: "now", op: ">", value: 55, unit: "dBZ" }] },
    { color: "gray", label: "", note: "", all: [{ read: "rain", how: "now", op: ">", value: 15, unit: "dBZ" }] },
  ],
};

describe("rules to code", () => {
  it("reads like the approved example", () => {
    expect(codeOf(DANGER)).toBe(`layer "Danger spots"
  color pink "Rotation inside the storm"
    where rotation > 0.4 and rain > 30 dBZ
  color orange "Very heavy core, hail possible"
    where rain > 55 dBZ
  color gray where rain > 15 dBZ
`);
  });
  it("writes numbers the way people do", () => {
    expect([0.1 + 0.2, 1e-7, 30, -0, -2.5, NaN, Infinity, 1 / 3].map(digits)).toEqual(["0.3", "0.0000001", "30", "0", "-2.5", "0", "0", "0.333333333333"]);
  });
  it("keeps what can't be in quotes out of them", () => {
    const code = codeOf({ ...DANGER, name: 'My "best"\nlayer', rules: [{ ...DANGER.rules[0]!, label: '"  ' }] });
    expect(info(code).name).toBe("My best layer");
    expect(info(code).rules[0]!.label).toBe("");
  });
});

describe("code to rules", () => {
  it("gives back what the sliders had", () => {
    expect(info(codeOf(DANGER))).toMatchObject({ sliders: DANGER, why: null, loses: false });
  });
  it("gives back any rules there can be", () => {
    const next = random(7);
    const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
    const condition = (): Condition => {
      const read = pick(READ_NAMES);
      const how = pick<How>(hasBefore(read) ? ["now", "size", "change", "before"] : ["now", "size"]);
      const [from, to] = readOf(read).range;
      return { read, how, op: pick<Op>([">", ">=", "<", "<="]), value: Number((from + next() * (to - from)).toFixed(pick([0, 1, 2]))) + 0, unit: pick([readOf(read).unit, ...(readOf(read).units ?? [])]) };
    };
    for (let n = 0; n < 150; n++) {
      const rules: LayerRules = {
        name: `Layer ${n}`,
        note: pick(["", "What it is for.", "Two lines.\n\nWith a gap: \"quoted\" # and a sign"]),
        rules: Array.from({ length: 1 + Math.floor(next() * 12) }, (_, i) => {
          const color = i ? pick<LayerColor | "none">([...(Object.keys(LAYER_COLORS) as LayerColor[]), "none"]) : "pink";
          return { color, label: color === "none" ? "" : pick(["", "A text", "Más de 50 dBZ (granizo)"]), note: pick(["", "Why."]), all: Array.from({ length: Math.floor(next() * 4) }, condition) };
        }),
      };
      const i = info(codeOf(rules));
      expect({ code: codeOf(rules), sliders: i.sliders, loses: i.loses }).toEqual({ code: codeOf(rules), sliders: rules, loses: false });
    }
  });
  it("reads conditions written the other way around", () => {
    expect(info('layer "x"\ncolor pink where 30 dBZ < rain and -20 kt >= wind').rules[0]!.all).toEqual([
      { read: "rain", how: "now", op: ">", value: 30, unit: "dBZ" },
      { read: "wind", how: "now", op: "<=", value: -20, unit: "kt" },
    ]);
  });
  it.each([
    ["rain > 50 dBZ or rotation > 1", "either-or"],
    ["rain > 50 dBZ and (rotation > 1 or rotation < -1)", "either-or"],
    ["not (rain > 50 dBZ)", "other-math"],
    ["rain / 2 > 20 dBZ", "other-math"],
    ["rain > rain_before", "other-math"],
    ["rain_before - rain > 5 dBZ", "other-math"],
    ["(rain else 0 dBZ) > 5 dBZ", "other-math"],
    ["wind to km/s > 0.01 km/s", "other-math"],
    ["abs(wind to mph) > 50 mph", "other-math"],
    ["rain > (20 + 5) as dBZ", "other-math"],
  ])("opens %j in the editor only", (where, why) => {
    const i = info(`layer "x"\ncolor pink where ${where}`);
    expect([i.sliders, i.why]).toEqual([null, why]);
    expect(i.rules[0]!.text).toBe(where);
  });
  it("opens code with values or functions of its own in the editor only", () => {
    expect(info('layer "x"\nlet hail = rain > 55 dBZ\ncolor pink where hail').why).toBe("own-values");
    expect(info('layer "x"\nconst HAIL = 55 dBZ\ncolor pink where rain > HAIL').why).toBe("own-values");
    expect(info('layer "x"\nfn hail(r: dBZ) -> bool { return r > 55 dBZ }\ncolor pink where hail(rain)').why).toBe("functions");
  });
  it("says when a comment would be lost", () => {
    const code = '# Top.\nlayer "a # b"\n  # Mine.\n  color pink "c # d" where rain > 5 dBZ';
    expect(info(code)).toMatchObject({ loses: false, sliders: { note: "Top.", rules: [{ note: "Mine." }] } });
    expect(info(`${code} # here`).loses).toBe(true);
    expect(info(`${code}\n# the end`).loses).toBe(true);
  });
});

describe("the ready-made layers", () => {
  it.each(READY_MADE.map((l) => [l.id, l] as const))("%s compiles, and opens in the sliders", (_, l) => {
    const i = info(l.code);
    expect(i.sliders).not.toBeNull();
    expect(i.loses).toBe(false);
    expect(codeOf(i.sliders!)).toBe(l.code);
    // Its legend is written out.
    for (const r of i.rules) expect(r.color === "none" || r.label.length > 3).toBe(true);
  });
});

describe("the guide (docs/STORMY.md)", () => {
  const guide = readFileSync(path.join(process.cwd(), "docs/STORMY.md"), "utf8");
  it("has layers that compile", () => {
    const layers = [...guide.matchAll(/```layer\n([^]*?)```/g)].map((m) => m[1]!);
    expect(layers.length).toBeGreaterThan(1);
    for (const code of layers) expect(openLayer(code)).toHaveProperty("ready");
  });
  it("names everything a layer can read, and every color", () => {
    for (const name of READ_NAMES) expect(guide).toContain(`\`${name}\``);
    expect(guide).toContain(`The colors are ${Object.keys(LAYER_COLORS).slice(0, -1).join(", ")} and gray.`);
  });
});
