import { afterEach, expect, it, vi } from "vitest";
import { showNote } from "./show";
import type { Note } from "./tell";

afterEach(() => vi.unstubAllGlobals());

const NOTE = { title: "Tornado Warning: Home", body: "", silent: false, data: { tag: "a", at: 0 } } as Note;
/** A browser that says it has shown a notification `forgets` times without doing so. */
function browser(chromium: boolean, forgets: number) {
  vi.stubGlobal("navigator", chromium ? { userAgentData: {} } : {});
  const screen: { title: string; tag: string; data: object; close(): void }[] = [];
  const showNotification = vi.fn(async (title: string, { tag, data }: { tag: string; data: object }) => {
    if (forgets-- > 0) return;
    const old = screen.findIndex((n) => chromium && n.tag === tag);
    if (old >= 0) screen.splice(old, 1);
    const made = { title, tag, data, close: () => void screen.splice(screen.indexOf(made), 1) };
    screen.push(made);
  });
  return { screen, showNotification, reg: { showNotification, getNotifications: async () => [...screen] } as unknown as ServiceWorkerRegistration };
}

it("shows one again that Chromium only says it has shown", async () => {
  const b = browser(true, 1);
  await showNote(b.reg, NOTE);
  expect([b.screen.map((n) => n.title), b.showNotification.mock.calls.length]).toEqual([["Tornado Warning: Home"], 2]);
});

it("shows it once when it's there", async () => {
  const b = browser(true, 0);
  await showNote(b.reg, NOTE);
  expect(b.showNotification).toHaveBeenCalledTimes(1);
});

it("never shows a second one in Safari, which would keep both", async () => {
  const b = browser(false, 0);
  b.reg.getNotifications = async () => [];
  await showNote(b.reg, NOTE);
  expect([b.screen.length, b.showNotification.mock.calls.length]).toEqual([1, 1]);
});
