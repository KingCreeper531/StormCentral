/**
 * Links to the website that Android opens in the app (the manifest's App Links, verified by
 * public/.well-known/assetlinks.json). Android only brings the app up; going to the linked page is ours to do.
 */
import { isNativeApp, PUBLIC_APP_URL } from "@/lib/platform";

/** The addresses the app opens: the website and its backup server, which has the same pages. */
export const LINK_HOSTS: readonly string[] = [new URL(PUBLIC_APP_URL).host, "storm-central-pi.vercel.app"];

/** The page a link leads to, as a path of the app itself; null for the bare address, which only opens the app, and for what isn't a page. */
export function linkedPage(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || !LINK_HOSTS.includes(url.host)) return null;
  // Two slashes at the start would lead to another site.
  if (url.pathname.startsWith("//") || url.pathname.startsWith("/api/")) return null;
  // People write it by hand; the website sends it on (next.config.ts).
  if (/^\/radar\/?$/.test(url.pathname)) {
    url.pathname = "/";
    url.searchParams.set("mode", "severe");
  }
  const page = url.pathname + url.search + url.hash;
  return page === "/" ? null : page;
}

let following = false;

/** Goes to the page of each link the app is opened with. The one that started it is kept by Android's side until this listens. */
export async function followAppLinks(go: (page: string) => void = (page) => window.location.assign(page)) {
  if (following || !isNativeApp()) return;
  following = true;
  try {
    const { App } = await import("@capacitor/app");
    await App.addListener("appUrlOpen", ({ url }) => {
      const page = linkedPage(url);
      if (page) go(page);
    });
  } catch {
    following = false; // an app without the plugin: links only open it, as before
  }
}
