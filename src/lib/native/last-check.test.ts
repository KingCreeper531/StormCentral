import { expect, it } from "vitest";
import { addWords, translator } from "../i18n/core";
import { ALERTS } from "../i18n/es/alerts";
import { lastCheckText } from "./last-check";
import CASES from "./last-checks.json";

addWords("es", ALERTS);
const [en, es] = [translator("en"), translator("es")];

it.each(CASES)("says in both languages: $en", ({ check, was, en: english, es: spanish }) => {
  const now = { lastCheck: JSON.stringify(check), lastResult: null };
  expect(lastCheckText(now, en)).toBe(english);
  expect(lastCheckText(now, es)).toBe(spanish);
  // What an app from before the codes saved, or still says.
  expect(lastCheckText({ lastResult: was }, en)).toBe(english);
  expect(lastCheckText({ lastResult: was }, es)).toBe(spanish);
});

it("never says that there are no warnings: it only knows the kinds somebody chose", () => {
  expect(lastCheckText({ lastResult: "no active warnings for 2 places" }, en)).toBe("none of the warnings you chose for 2 places");
});

it("the new code goes before an old sentence still there", () => {
  expect(lastCheckText({ lastCheck: '{"not":"off"}', lastResult: "no places to watch" }, en)).toBe("notifications are off in Storm Central");
});

it("says nothing rather than something broken", () => {
  for (const lastCheck of ["", "{", "null", "[]", "7", '{"not":"asleep"}', '{"places":3}']) expect(lastCheckText({ lastCheck, lastResult: null }, en), lastCheck).toBeNull();
  for (const lastResult of [null, "", "all quiet", "2 active warnings"]) expect(lastCheckText({ lastResult }, es)).toBeNull();
  // From an app newer than the page.
  expect(lastCheckText({ lastCheck: '{"watched":1,"known":1,"warnings":0,"sent":0,"problems":[{"what":"tides"}]}', lastResult: null }, en)).toBe("none of the warnings you chose for 1 place");
});
