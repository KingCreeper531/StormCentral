/** Whether warnings while the app is closed were ever switched on here: a word in the page's own storage, so that nobody else has to load the code for them. */
const KEY = "stormcentral:push";
const CHANGED = "stormcentral:push-flag";

export const pushFlag = (): boolean => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export function setPushFlag(on: boolean) {
  try {
    if (on === pushFlag()) return;
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    /* No storage: then there is none for the rest either. */
  }
  window.dispatchEvent(new Event(CHANGED));
}

export function onPushFlag(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}
