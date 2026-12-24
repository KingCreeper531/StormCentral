import { describe, expect, it } from "vitest";
import { LAYER_MISTAKES } from "../../i18n/es/layer-mistakes";
import { random } from "../nexrad/test-sweeps";
import { openLayer } from "./compile";
import { loadMistakeWords, mistakeWords } from "./mistakes";
import { READY_MADE } from "./ready-made";

const es = mistakeWords(LAYER_MISTAKES);
const mistakes = (code: string) => {
  const l = openLayer(code);
  return "mistakes" in l ? l.mistakes : [];
};
const layer = (body: string) => `layer "x"\n${body}`;

describe("mistakes in Spanish", () => {
  it.each([
    [layer("color pink where rain > 50"), "Esto compara dBZ con un número sin unidad.", "A este número le falta la unidad. Escribe `50 dBZ`."],
    [layer("color red where rain > 50 dBZ"), "Aquí no existe el color `red`.", "El rojo es para los avisos oficiales de tornado. Usa pink, purple u orange."],
    [layer("color pink where rein > 50 dBZ"), "Stormy no conoce `rein`.", "¿Quisiste decir `rain`?"],
    [layer("color pink where rain >"), "Aquí va un valor, pero la línea termina.", ""],
    [layer("color pink rain > 50 dBZ"), "Aquí falta `where` y cuándo, pero hay `rain`.", ""],
    [layer("color pink where rain > 5 km"), "Esto compara dBZ con km.", "Uno es la fuerza de un eco y el otro una longitud."],
    ['layer "Tornado Warning"\ncolor pink where rain > 5 dBZ', "Este nombre suena como un aviso oficial.", "Esos solo los emite el servicio meteorológico. Di mejor lo que muestra la capa."],
    ["color pink where rain > 5 dBZ", "Esta capa no tiene nombre.", 'Empieza con uno: `layer "Lluvia fuerte"`.'],
  ])("%s", (code, text, hint) => {
    const [m] = mistakes(code);
    expect([es(m!.text), es(m!.hint)]).toEqual([text, hint]);
  });

  it("keeps what changes in each line, and has no dashes or emoji", () => {
    const holes = (s: string) => [...s.matchAll(/\{(\d)\}/g)].map((m) => m[1]).sort().join();
    for (const [en, to] of Object.entries(LAYER_MISTAKES)) {
      expect(holes(to), en).toBe(holes(en));
      expect(to.trim(), en).not.toBe("");
      expect(to).not.toMatch(/[–—]|\p{Extended_Pictographic}/u);
    }
  });

  it("knows whatever the compiler says about a layer", () => {
    const next = random(11);
    const pick = <T>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
    const LOOP = `fn grow(x: f32 dBZ?) -> f64 {\n  var n = 0.0\n  let y = x else return 0\n  for i in 0..5 {\n    if y > 20 dBZ { n += 1 } else { skip }\n  }\n  while n < 3 { n = n + 1 }\n  return n\n}\nconst most = 5 km\nunit gate = 250 m\nlet far = from_radar > most\n`;
    const sources = [...READY_MADE.map((l) => l.code), `layer "x"\n${LOOP}color pink "big" where grow(rain) > 2 and not far\ncolor teal where abs(wind) > 20 kt or max(zdr, 1 dB) > 2 dB\n`];
    const WORDS = ["where", "and", "or", "not", "color", "let", "var", "fn", "return", "for", "in", "while", "if", "else", "missing", "true", "each", "sum", "new", "fail", "skip", "stop", "const", "unit", "layer", "as", "to", "is", "export", "rain", "wind", "zdr", "rotation", "from_place", "grow", "far", "most", "n", "abs", "sqrt", "sin", "min", "pow", "clamp", "floor", "i32", "u32", "f32", "f64", "bool", "kt", "mph", "km", "deg", "rad", "dBZ", "number", "pink", "red", "none", "paint", '"Tornado watch"', '"a', "0", "1", "2.5", "3.x", "9999999999", "(", ")", "{", "}", "[", "]", ",", "+", "-", "*", "/", "//", "%", "<", ">", "==", "=", "+=", "?", "->", "..", "&", "!", ";", "~", ":", "\n"];
    const unknown = new Map<string, string>();
    let seen = 0;
    const all = new Set<string>();
    for (let n = 0; n < 4000; n++) {
      const t = pick(sources).match(/"[^"\n]*"|[A-Za-z_][\w]*|[\d.]+|\s+|[^\s\w]/g)!;
      for (let k = 0; k <= Math.floor(next() * 2); k++) {
        const at = Math.floor(next() * t.length);
        const how = next();
        if (how < 0.3) t.splice(at, 1);
        else if (how < 0.65) t[at] = pick(WORDS);
        else t.splice(at, 0, " ", pick(WORDS), " ");
      }
      const code = t.join("");
      for (const m of mistakes(code)) {
        for (const line of [m.text, m.hint]) {
          if (!line) continue;
          seen++;
          all.add(line);
          if (es(line) === line && !/^[^a-z]*$/i.test(line) && LAYER_MISTAKES[line] !== line) unknown.set(line, code);
        }
      }
    }
    expect([...unknown.keys()]).toEqual([]);
    expect(seen).toBeGreaterThan(2000);
    expect(all.size).toBeGreaterThan(300);
  }, 60_000);

  it("comes when it's needed, and leaves English alone", async () => {
    expect((await loadMistakeWords("en"))("Use `let`.")).toBe("Use `let`.");
    expect((await loadMistakeWords("es"))("Use `let`.")).toBe("Usa `let`.");
    expect((await loadMistakeWords("es"))("something new")).toBe("something new");
  });
});
