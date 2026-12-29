/**
 * How somebody signed in last on this device, so that whoever types their name gets the fields at once instead of the
 * buttons. Only the way, never who. Signing out takes it away.
 */
const KEY = "stormcentral:sign-in-way";

export function rememberWay(way: "password" | "code" | "passkey" | "google") {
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
/** With a password or a code: both begin with the name. */
export function usesFields(): boolean {
  try {
    return ["password", "code"].includes(localStorage.getItem(KEY) ?? "");
  } catch {
    return false;
  }
}

/** The same in the page itself, so that on a slow line nothing changes under a finger once our code runs. In our apps' windows Google signs nobody in. Opened anew while somebody was reading their code, neither of the two is shown. */
export const WAY_BOOT_SCRIPT = `try{var s=location.search;if(/[?&]step=(code|digits|keep|device|offer|google)(&|$)/.test(s))document.documentElement.dataset.elsewhere="";else if(window.stormcentralDesktop||(window.Capacitor&&Capacitor.isNativePlatform&&Capacitor.isNativePlatform())||(/[?&]step=password(&|$)/.test(s)||(!/[?&]step=/.test(s)&&/^(password|code)$/.test(localStorage.getItem("${KEY}")))))document.documentElement.dataset.fields=""}catch(e){}`;
