import { describe, expect, it } from "vitest";
import "./all";
import { translator } from "./core";
import { ES } from "./es";
import { CANADA_EVENTS } from "./es/canada-events";
import { EVENTS } from "./es/events";

/*
 * The weather service's own Spanish: its dictionary (weather.gov/mfl/EngSpaDict), its phone alerts (weather.gov/wrn/wea360)
 * and San Juan's bulletins. Read December 2026. Where countries differ, the word most people in the US understand:
 * - "evacuar", not "desalojar" (San Juan's word): in Mexico and Texas a "desalojo" is an eviction. And not "sal", which
 *   can be taken for stepping outside.
 * - "clóset", not "armario": that is a piece of furniture, and nobody should shelter in one.
 * - "conducir", as the weather service writes, not "manejar": understood by all, if not said by all.
 * - "hielo granulado" for sleet: "aguanieve" is wet snow, which does no harm.
 * - A hurricane center's "advisory" is a "boletín": its own "Advertencia" would also be the word for the mildest of the three.
 * - "hasta nuevo aviso" stays: everybody's phrase for it, and the weather service's.
 */
const PAIRS = Object.entries(ES);
const wrong = (en: RegExp, es: RegExp, except?: RegExp) => PAIRS.filter(([e, s]) => en.test(e) && !es.test(s) && !except?.test(e)).map(([e, s]) => `${e} => ${s}`);
/** The other way round: the word stands in Spanish, and nothing in English asks for it. */
const extra = (es: RegExp, en: RegExp, except?: RegExp) => PAIRS.filter(([e, s]) => es.test(s.replace(/hasta nuevo aviso/gi, "")) && !en.test(e) && !except?.test(e)).map(([e, s]) => `${e} => ${s}`);

const VERB = /Watch (live|my|for|the|visible)|places? to watch|being watched|server watches|watch for|\{watch/;

describe("watch, warning, advisory and alert", () => {
  it("are vigilancia, aviso, advertencia and alerta in every text, and never one for the other", () => {
    expect(wrong(/\bwarnings?\b(?!\})/i, /avis[oa]/i, /^Practice a tornado warning$/)).toEqual([]);
    expect(wrong(/\bwatch(es)?\b/i, /vigilancia/i, VERB)).toEqual([]);
    expect(wrong(/\badvisor(y|ies)\b/i, /advertencia|boletín|boletines/i)).toEqual([]);
    expect(wrong(/\balerts?\b/i, /alerta/i)).toEqual([]);
    expect(extra(/\bavisos?\b/i, /\bwarn/i, /^Blue on the map: the river it names|^Silent mode and Focus/)).toEqual([]);
    expect(extra(/vigilancias?\b/i, /\bwatch/i)).toEqual([]);
    expect(extra(/advertencias?\b/i, /\badvisor/i)).toEqual([]);
    expect(extra(/\balertas?\b/i, /\balert/i)).toEqual([]);
  });

  it("begin every event's name by its kind", () => {
    const KIND: Record<string, string> = { Warning: "Aviso", Watch: "Vigilancia", Advisory: "Advertencia", Statement: "Comunicado", Emergency: "Emergencia", Alert: "Alerta" };
    const kindOf = (e: string) => /(Warning|Watch|Advisory|Statement|Emergency|Alert)$/.exec(e)?.[1];
    expect(Object.entries(EVENTS).filter(([e, s]) => kindOf(e) && !s.startsWith(`${KIND[kindOf(e)!]} `))).toEqual([]);
    // What each is about reads the same in its watch, its warning and its advisory.
    const about = (e: string) => EVENTS[e]?.replace(/^\S+ /, "");
    for (const e of Object.keys(EVENTS)) for (const other of ["Watch", "Advisory"]) {
      const pair = e.replace(/Warning$/, other);
      if (pair !== e && EVENTS[pair]) expect(about(pair), pair).toBe(about(e));
    }
    expect([EVENTS["Tornado Warning"], EVENTS["Flash Flood Warning"], EVENTS["Extreme Wind Warning"], EVENTS["Storm Surge Warning"], EVENTS["Red Flag Warning"], EVENTS["Fire Weather Watch"]]).toEqual(
      ["Aviso de tornado", "Aviso de inundaciones repentinas", "Aviso de vientos extremos", "Aviso de marejada ciclónica", "Aviso de bandera roja", "Vigilancia de incendios"]);
    // The wind at sea, not a thunderstorm.
    expect([EVENTS["Storm Warning"], CANADA_EVENTS["of: Storm"]]).toEqual(["Aviso de vientos de tormenta", "vientos de tormenta"]);
  });
});

describe("the words for danger", () => {
  it("are the ones people know", () => {
    expect(wrong(/\bbasement/i, /sótano/i)).toEqual([]);
    expect(wrong(/mobile home/i, /casas? móvil/i)).toEqual([]);
    expect(wrong(/flash flood/i, /(inundación|inund\.) repentina|inundaciones repentinas/i)).toEqual([]);
    expect(wrong(/storm surge/i, /marejada ciclónica/i)).toEqual([]);
    expect(wrong(/\bhail/i, /graniz/i)).toEqual([]);
    expect(wrong(/\bgust/i, /ráfaga/i)).toEqual([]);
    expect(wrong(/take cover/i, /refúgia|refugio/i)).toEqual([]);
    expect(PAIRS.filter(([, s]) => /armario|aguanieve|desaloj|te ordenan salir|\bsal (de inmediato|ahora)|manoplas|barricada|tormentas giran/i.test(s))).toEqual([]);
  });

  it("say as much as in English: at once, now, never", () => {
    expect(wrong(/\b(right away|at once|immediately)\b/i, /de inmediato|inmediatamente|al momento|al instante|enseguida|a la vez|al mismo tiempo/i, /show at once|told at once|A tornado warning and/)).toEqual([]);
    expect(wrong(/\bnever\b/i, /nunca|jamás|ningun|ningún/i)).toEqual([]);
  });
});

describe("a value in a Spanish sentence", () => {
  const es = translator("es");
  it("has its article at one o'clock, and inches by their name", () => {
    const at = (time: string) => es("Arriving around {time} (in about {n} min).", { time, n: 1 });
    expect(at("1:05 p. m.")).toBe("Llega cerca de la 1:05 p. m. (en 1 min).");
    expect(at("01:05")).toContain("de la 01:05");
    for (const time of ["10:15 p. m.", "11 a. m.", "13:00", "3:12 p. m."]) expect(at(time)).toContain(`de las ${time}`);
    expect(es("Hail to {size}.", { size: "1.75 in" })).toBe("Granizo de hasta 1.75 pulgadas.");
    expect(es("Hail to {size}.", { size: "1\u00a0in" })).toBe("Granizo de hasta 1\u00a0pulgada.");
    // Midnight comes with its article (push/tell.ts), and one of something isn't "unos".
    expect(es("It was in effect until {time}. Open Storm Central to see what is on now.", { time: "la medianoche" })).toMatch(/^Estuvo vigente hasta la medianoche\./);
    expect(es("Rain starting in about {n} min", { n: 1 })).toBe("Lluvia en 1 min");
    // Inches and miles are feminine, millimeters and kilometers masculine: before a measure "alrededor de" or "cerca de".
    expect(PAIRS.filter(([, s]) => /\bun[oa]s \{(amount|size|distance|speed|gap|height)\}|un[oa]s \{n\} \{unit\}/i.test(s))).toEqual([]);
    // Not in the words of others.
    expect(es("{agency}: {text}", { agency: "NWS", text: "about 2 in of rain" })).toBe("NWS: about 2 in of rain");
  });
});
