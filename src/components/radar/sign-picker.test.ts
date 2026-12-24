import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";

const show = async (kinds: string[]) => {
  vi.resetModules();
  vi.doMock("@/lib/places/places", () => ({ SHOWN_KINDS: kinds }));
  const { SignPicker } = await import("./sign-picker");
  return renderToString(createElement(SignPicker, { value: ["school"], onChange: () => {} }));
};
afterEach(() => vi.doUnmock("@/lib/places/places"));

it("has a switch for each kind there is a list for, and nothing at all without lists", async () => {
  const html = await show(["airport", "school", "hospital"]);
  expect(html.match(/role="switch"/g)).toHaveLength(2);
  expect(html).not.toMatch(/ospital/);
  expect(await show([])).toBe("");
});
