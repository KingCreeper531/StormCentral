import { expect, it } from "vitest";
import { COMMUNITY } from "../i18n/es/community";
import { HELD, MOD_REASON_LABELS, REFUSED, REFUSED_BIO, REFUSED_NAME } from "./reasons";

it("every reason has its words in Spanish", () => {
  const all = [REFUSED, REFUSED_NAME, REFUSED_BIO, HELD, MOD_REASON_LABELS].flatMap((words) => Object.values(words));
  expect(all.filter((text) => !COMMUNITY[text])).toEqual([]);
});
