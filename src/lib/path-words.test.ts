import { describe, expect, it } from "vitest";
import "./i18n/all";
import { translator } from "./i18n/core";
import { everywhere, townsIntro } from "./path-list-words";
import { anyMinute, isSoon } from "./path-words";
import { townTime } from "./path-towns";

const en = translator("en");
const es = translator("es");

describe("a warned storm's times in words", () => {
  it("never tells when the storm gets there, only that it can be any minute and when its middle is due", () => {
    expect(anyMinute("2:28 AM", en)).toBe("It can be here any minute. The middle of the storm about 2:28 AM.");
    expect(anyMinute("las 2:28 a.m.", es)).toBe("Puede llegar en cualquier momento. El centro de la tormenta, a eso de las 2:28 a.m.");
    expect(townTime({ here: false }, "2:28 AM", en)).toBe("middle about 2:28 AM");
    expect(townTime({ here: false }, "las 2:28", es)).toBe("el centro pasa a eso de las 2:28");
  });
  it("keeps any minute for the warned area and for half an hour around it", () => {
    expect([isSoon(true, 55), isSoon(false, 30), isSoon(false, 31)]).toEqual([true, true, false]);
    expect(anyMinute("3:20 AM", en, false)).toBe("It may come this way. The middle of the storm about 3:20 AM.");
    expect(anyMinute(null, es, false)).toBe("Podría venir hacia aquí.");
  });
  it("has no clock time without one, and none for a town the storm is over or beside", () => {
    expect(anyMinute(null, en)).toBe("It can be here any minute.");
    expect(townTime({ here: false }, null, en)).toBe("any minute");
    expect(townTime({ here: true }, "2:28 AM", en)).toBe("now");
    expect(townTime({ here: true }, "las 2:28", es)).toBe("ahora");
    expect(townsIntro(false, en)).not.toContain("times");
  });
  it("says beside a list that the towns in it aren't all", () => {
    expect(everywhere(en)).toBe("Everywhere in the warned area can be hit, not only in these places.");
    expect(everywhere(es)).not.toBe(everywhere(en));
  });
});

it("has every one of these words in Spanish too, also on air", () => {
  for (const en of ["any minute, our estimate", "within the hour, our estimate", "It may come this way.", "any minute", "middle about {time}", "It can be there any minute.", "It can be there any minute. The times are for the middle of the storm.", "It can be here any minute.", "The middle of the storm about {time}.", "Our estimate from the storm's motion in the warning."]) expect(es(en, { time: "x" }), en).not.toBe(en.replace("{time}", "x"));
});
