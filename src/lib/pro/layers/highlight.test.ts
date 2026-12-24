import { describe, expect, it } from "vitest";
import { colorsIn, lines, tokens } from "./highlight";
import { READY_MADE } from "./ready-made";

const CODE = `# A note: "color" pink\nlayer "Hail # 1"\n  color pink "Big"\n    where rain_before to mph >= 55.5 dBZ and abs(wind) < 3 kt\n`;

describe("a layer's code in color", () => {
  it("is the same text, whatever is in it", () => {
    for (const code of [...READY_MADE.map((l) => l.code), CODE, "", "\n\n", 'layer "open\n <b>&amp;</b> ñ \u202e 🌪 ~`', "color pink\r\nwhere"]) {
      expect(tokens(code).map((x) => x.text).join("")).toBe(code);
      expect(lines(code).map((l) => l.map((x) => x.text).join("")).join("\n")).toBe(code);
    }
    expect(lines("")).toEqual([[]]);
  });
  it("knows the words apart", () => {
    const kinds = Object.fromEntries(tokens(CODE).filter((x) => x.kind).map((x) => [x.text, x.kind]));
    expect(kinds).toEqual({
      '# A note: "color" pink': "note",
      layer: "word",
      '"Hail # 1"': "text",
      color: "word",
      pink: "color",
      '"Big"': "text",
      where: "word",
      rain_before: "read",
      to: "word",
      mph: "unit",
      "55.5": "number",
      dBZ: "unit",
      and: "word",
      abs: "call",
      wind: "read",
      "3": "number",
      kt: "unit",
    });
  });
  it("gives a list its colors", () => {
    expect(colorsIn(CODE)).toEqual(["pink"]);
    expect(colorsIn(READY_MADE[0]!.code)).toEqual(["pink", "orange", "gold", "gray"]);
    expect(colorsIn('layer "x"\ncolor red where true\ncolor none where true\n# color blue where true\n  color constructor where true')).toEqual([]);
  });
});
