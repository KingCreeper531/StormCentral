import { act, createElement, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { barePage } from "./test-page";
import { AskedFrom, usePanelFocus } from "./use-panel-focus";

afterEach(() => void vi.unstubAllGlobals());

/** Whether a panel takes the focus from `at`, when it was asked for from `from` (null: its code was there at once). */
async function takes(at: unknown, from: unknown) {
  const page = barePage();
  Object.defineProperty(document, "activeElement", { value: at, configurable: true });
  const focus = vi.fn();
  const Panel = () => {
    const ref = useRef({ focus, scrollIntoView: vi.fn(), contains: () => false } as unknown as HTMLElement);
    usePanelFocus(ref, "draw");
    return null;
  };
  const root = createRoot(page);
  await act(async () => root.render(createElement(AskedFrom, { value: { current: from as Element | null } }, createElement(Panel))));
  return focus.mock.calls.length > 0;
}
const field = { closest: () => ({}) };
const button = { closest: () => null };

it("takes the focus when a panel opens, but not from whoever types by the time a late one comes", async () => {
  expect(await takes(field, null)).toBe(true);
  expect(await takes(button, button)).toBe(true);
  expect(await takes(field, field)).toBe(true);
  expect(await takes(field, button)).toBe(false);
});
