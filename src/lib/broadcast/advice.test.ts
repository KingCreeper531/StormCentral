import { describe, expect, it } from "vitest";
import { translator } from "../i18n";
import "../i18n/all";
import { AIR_ADVICE, airAdvice, hazardLine } from "./advice";

const en = translator("en");
const es = translator("es");
const w = (event: string, tags: string[] = [], hazards: { maxHail?: string; maxWind?: string } = {}) => ({ event, tags, hazards });
const say = (...a: Parameters<typeof airAdvice>) => {
  const { lead, rest } = airAdvice(...a);
  return `${lead} | ${rest}`;
};

describe("what to do, on air", () => {
  it("is the NWS's own line for each kind of warning", () => {
    expect(say(w("Tornado Warning"), en)).toBe("Take cover now! | Move to a basement or an interior room on the lowest floor.");
    expect(say(w("Tornado Warning", ["TORNADO EMERGENCY"]), en)).toBe("Take cover now! | Move to a basement or an interior room on the lowest floor.");
    expect(say(w("Extreme Wind Warning"), en)).toBe("Take cover now! | Move to an interior room of a sturdy building, away from windows.");
    expect(say(w("Severe Thunderstorm Warning"), en)).toBe("For your protection | move to an interior room on the lowest floor of a building.");
    expect(say(w("Flash Flood Warning"), en)).toBe("Turn around, don't drown | when encountering flooded roads.");
    expect(say(w("Flash Flood Warning", ["FLASH FLOOD EMERGENCY"]), en)).toBe("Move to higher ground now. | Act quickly to protect your life.");
  });

  it("starts with what a severe thunderstorm brings, when the warning says", () => {
    const a = w("Severe Thunderstorm Warning", [], { maxWind: "60 MPH", maxHail: "1.00" });
    expect(say(a, en)).toBe("60 mph wind and quarter size hail. | Move to an interior room on the lowest floor of a building.");
    expect(say(a, es)).toBe("Viento de 60 mph y granizo de 1 pulgada. | Muévase a una habitación interior en el piso más bajo.");
    expect(say(w("Severe Thunderstorm Warning", ["DESTRUCTIVE"], { maxWind: "80 MPH" }), en)).toBe("80 mph wind. | Take shelter in a sturdy building, away from windows.");
  });

  it("names hail as the NWS does, and gives inches for a size without a name", () => {
    expect(hazardLine(w("", [], { maxHail: "2.75" }), en)).toBe("Baseball size hail.");
    expect(hazardLine(w("", [], { maxHail: "3.50" }), en)).toBe("3.5 inch hail.");
    expect(hazardLine(w("", [], { maxHail: "0.25", maxWind: "34 KTS" }), en)).toBeNull();
    expect(hazardLine(w("", [], {}), en)).toBeNull();
  });

  it("has the NWS's Spanish for every line", () => {
    for (const { lead, rest } of Object.values(AIR_ADVICE)) {
      expect(es(lead), lead).not.toBe(lead);
      expect(es(rest), rest).not.toBe(rest);
    }
    expect(say(w("Tornado Warning"), es)).toBe("¡Busque refugio ahora! | En un sótano o en el interior de un cuarto en el nivel más bajo.");
    expect(say(w("Flash Flood Warning"), es)).toBe("Vire, no se ahogue | cuando se encuentre con carreteras inundadas.");
  });
});
