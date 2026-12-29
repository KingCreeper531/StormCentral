import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { holdPage } from "@/lib/keep-view";
import { isWritten, watchUnsent } from "./unsent";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => (vi.useRealTimers(), vi.unstubAllGlobals()));

it("knows of what is written and not sent, until it's sent, emptied or given up", () => {
  const page = new EventTarget();
  vi.stubGlobal("document", page);
  const tell = vi.fn();
  const stop = watchUnsent(tell);
  const field = (tagName: string, type: string, role: string | null = null) => ({ tagName, type, value: "", isConnected: true, getAttribute: () => role });
  const type = (el: object, value: string, event = "input") => {
    Object.assign(el, { value });
    const e = new Event(event);
    Object.defineProperty(e, "target", { value: el });
    page.dispatchEvent(e);
  };
  const report = field("TEXTAREA", "textarea"), comment = field("INPUT", "text");
  type(field("INPUT", "text", "combobox"), "Tulsa");
  type(field("INPUT", "range"), "4");
  type(report, "  ");
  expect(tell).not.toHaveBeenCalled();
  type(report, "Hail as big as");
  type(comment, "Same here");
  expect(tell.mock.calls).toEqual([[true]]);
  // Sent: the form is gone.
  report.isConnected = false;
  vi.advanceTimersByTime(10_000);
  expect(tell).toHaveBeenCalledTimes(1);
  comment.value = "";
  vi.advanceTimersByTime(2_000);
  expect(tell.mock.calls).toEqual([[true], [false]]);
  const picture = field("INPUT", "file");
  type(picture, "", "change");
  expect(tell).toHaveBeenLastCalledWith(true);
  picture.isConnected = false;
  vi.advanceTimersByTime(2_000);
  expect(tell).toHaveBeenLastCalledWith(false);
  // A report that was begun and put away: its form is gone, and holds the page.
  const letGo = holdPage();
  expect(tell).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(60_000);
  expect(tell).toHaveBeenCalledTimes(5);
  letGo();
  vi.advanceTimersByTime(2_000);
  expect(tell).toHaveBeenLastCalledWith(false);
  type({ ...field("INPUT", "text"), inputMode: "search" }, "Tulsa");
  expect(tell).toHaveBeenCalledTimes(6);
  const url = field("INPUT", "url");
  type(url, "https://");
  expect(tell).toHaveBeenLastCalledWith(true);
  vi.advanceTimersByTime(60_000);
  // Saved in Settings, and still in its field; changed again, it counts again.
  let saved = false;
  const about = { ...field("TEXTAREA", "textarea"), closest: () => (saved ? {} : null) };
  tell.mockClear();
  type(about, "I watch storms");
  vi.advanceTimersByTime(4_000);
  saved = true;
  url.isConnected = false;
  vi.advanceTimersByTime(2_000);
  expect(tell.mock.calls).toEqual([[false]]);
  type(about, "I watch storms.");
  expect(tell).toHaveBeenLastCalledWith(true);
  saved = false;
  vi.advanceTimersByTime(4_000);
  expect(tell).toHaveBeenCalledTimes(2);
  tell.mockClear();
  stop();
  type(report, "x");
  holdPage()();
  expect(tell).not.toHaveBeenCalled();
  expect(isWritten(null)).toBe(false);
});
