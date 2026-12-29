/**
 * How somebody signed in last on this device, so that whoever types a password gets the fields at once instead of the
 * buttons. Only the way, never who. Signing out takes it away.
 */
const KEY = "stormcentral:sign-in-way";

export function rememberWay(way: "password" | "google") {
  try {
    localStorage.setItem(KEY, way);
  } catch {
    /* site data is blocked: the buttons, every time */
  }
}
export function forgetWay() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* there's nothing to forget then */
  }
}
export function usesPassword(): boolean {
  try {
    return localStorage.getItem(KEY) === "password";
  } catch {
    return false;
  }
}

/** The same in the page itself, so that on a slow line nothing changes under a finger once our code runs. In our apps' windows Google signs nobody in. */
export const WAY_BOOT_SCRIPT = `try{if(window.stormcentralDesktop||(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform())||(/[?&]step=password(&|$)/.test(location.search)||(!/[?&]step=/.test(location.search)&&localStorage.getItem("${KEY}")==="password")))document.documentElement.dataset.fields=""}catch(e){}`;
