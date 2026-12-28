import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { page } from "@/lib/old-page";
import { barePage } from "./test-page";
import type { OpeningModel } from "./use-opening";
import { useWarned } from "./use-warned";

const model = (o: { warning?: boolean; about?: string; known?: boolean } = {}) => ({ known: o.known ?? true, opening: { warning: o.warning ? {} : null, notice: o.about ? { about: o.about } : null } }) as unknown as OpeningModel;

it("notes that the page tells of a warning, or can't be sure that there's none, for as long as it does", async () => {
  const root = createRoot(barePage());
  const Page = ({ m }: { m: OpeningModel | null }) => (useWarned(m), null);
  const show = async (m: OpeningModel | null) => {
    await act(async () => root.render(createElement(Page, { m })));
    return page.warned;
  };
  expect(await show(model())).toBe(false);
  // By whichever list: the model's, with Canada's in it.
  expect(await show(model({ warning: true }))).toBe(true);
  // A tornado warning right beside the place.
  expect(await show(model({ about: "beside", known: false }))).toBe(true);
  expect(await show(model({ about: "unknown", known: false }))).toBe("unsure");
  expect(await show(model())).toBe(false);
  // Another part of the page does it: what that noted stays.
  page.warned = true;
  expect(await show(null)).toBe(false);
  page.warned = true;
  await act(async () => root.unmount());
  expect(page.warned).toBe(true);
  page.warned = false;
});
