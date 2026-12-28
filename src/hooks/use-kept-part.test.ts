import { expect, it } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { meanwhile } from "./use-kept-part";

const [en, es] = [translator("en"), translator("es")];

it("never leaves an empty place without a word: that its file is late, didn't come, or is gone", () => {
  const none = { failed: false, gone: false, late: false };
  expect(meanwhile(en, none, "10-day forecast")).toBeNull(); // a moment: grey boxes
  expect(meanwhile(en, { ...none, late: true })).toBe("Loading…");
  expect(meanwhile(en, { ...none, failed: true }, "10-day forecast")).toBe("10-day forecast couldn't be loaded. Check your connection.");
  expect(meanwhile(en, { ...none, failed: true })).toBe("This couldn't be loaded. Check your connection.");
  expect(meanwhile(en, { failed: true, gone: true, late: false }, "10-day forecast")).toMatch(/Reload the page/);
  for (const state of [{ late: true }, { failed: true }, { gone: true }]) expect(meanwhile(es, { ...none, ...state })).not.toBe(meanwhile(en, { ...none, ...state }));
});
