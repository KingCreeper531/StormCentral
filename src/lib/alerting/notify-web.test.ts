import { afterEach, describe, expect, it, vi } from "vitest";
import { showWebNotification } from "./notify-web";

const n = { id: 7, title: "Tornado Warning: Norman, OK", body: "Until 4:45 PM.", kind: "warning" as const };

/** A browser with this permission. `works`: whether a page may show one itself (Chrome on Android leaves it to the service worker). */
function browser(permission: NotificationPermission, works: boolean, registration?: object) {
  class Notification {
    static permission = permission;
    constructor() {
      if (!works) throw new TypeError("Illegal constructor");
    }
  }
  vi.stubGlobal("window", { Notification });
  vi.stubGlobal("Notification", Notification);
  vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registration } });
}

describe("showWebNotification", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("says whether it was shown, so a warning that wasn't is tried again", async () => {
    browser("granted", true);
    expect(await showWebNotification(n)).toBe(true);
    browser("denied", true);
    expect(await showWebNotification(n)).toBe(false);
  });

  it("leaves it to the service worker where the page can't", async () => {
    const showNotification = vi.fn(async () => {});
    browser("granted", false, { showNotification });
    expect(await showWebNotification(n)).toBe(true);
    expect(showNotification).toHaveBeenCalledWith(n.title, expect.objectContaining({ tag: "stormcentral-7", requireInteraction: true }));
    browser("granted", false, { showNotification: () => Promise.reject(new TypeError("no active worker")) });
    expect(await showWebNotification(n)).toBe(false);
    // Without one, waiting for it would never end.
    browser("granted", false);
    expect(await showWebNotification(n)).toBe(false);
  });
});
