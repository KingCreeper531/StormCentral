import { describe, expect, it } from "vitest";
import { emergencyIn } from "../alerts";
import list from "./emergency-sentences.json";

// Android: EmergencySentencesTest.java.
describe.each(["running", "ended", "mentioned"])("an emergency that is %s", (kind) => {
  it.each(list.sentences.filter((s) => s.kind === kind))("$says", ({ event, says }) => {
    const mine = event === "Tornado Warning" ? "tornado" : "flood";
    const other = mine === "tornado" ? "flood" : "tornado";
    for (const words of [says, says.toUpperCase()]) {
      expect(!!emergencyIn(event, {}, words)[mine], "by its words").toBe(kind === "running");
      expect(emergencyIn(event, {}, words)[other], "the other kind").toBeNull();
      expect(emergencyIn(event, { [mine]: "CATASTROPHIC" }, words)[mine], "with the tag").toBe("declared");
    }
  });
});
