import type { SettingEntry } from "@/lib/settings-search";

export { findSettings } from "@/lib/settings-search";

/** How long to look for a setting whose tab still has to be fetched, and for one whose heading is there already. */
const LOOK_MS = 8_000;
const LOOK_HERE_MS = 800;
const same = (a: string | null | undefined, b: string) => a?.trim() === b;
/** An element's own words, without those of the elements in it ("Terrain shading", not "Terrain shading 60%"). */
const ownWords = (e: Element) => [...e.childNodes].map((n) => (n.nodeType === Node.TEXT_NODE ? n.textContent : "")).join("");

/** The setting on the page: the element with its words. Its heading when it isn't there now. */
function onPage(root: Element, entry: SettingEntry, t: (key: string) => string): HTMLElement | null {
  const heading = t(entry.section);
  const section = [...root.querySelectorAll<HTMLElement>("section, .page-section")].find((s) => same(s.querySelector("h2")?.textContent, heading));
  const label = t(entry.label);
  const within = section ?? root;
  if (section && label === heading) return section.querySelector<HTMLElement>("h2");
  return (
    [...within.querySelectorAll<HTMLElement>("label, span, p, button, a")].find((e) => same(ownWords(e), label)) ??
    [...within.querySelectorAll<HTMLElement>("[aria-label]")].find((e) => same(e.getAttribute("aria-label"), label)) ??
    null
  );
}

/** Goes to a setting once its tab is there: in the middle of the screen, lit up for a moment, with the focus on its switch or its choices. */
export function goTo(root: () => Element | null, entry: SettingEntry, t: (key: string) => string) {
  const from = performance.now();
  const look = () => {
    const page = root();
    let at = page && onPage(page, entry, t);
    if (page && entry.behind && at && !at.checkVisibility()) {
      const opener = [...page.querySelectorAll("button")].find((b) => same(b.textContent, t(entry.behind!)));
      opener?.click();
      if (opener) return void requestAnimationFrame(look);
    }
    if (!at) {
      at = (page && [...page.querySelectorAll<HTMLElement>("h2")].find((h) => same(h.textContent, t(entry.section)))) ?? null;
      if (performance.now() - from < (at ? LOOK_HERE_MS : LOOK_MS)) return void setTimeout(look, 100);
      if (!at) return;
    }
    // The whole row: the words with what they switch.
    const row = at.matches("h2") ? at : (at.closest<HTMLElement>("label, [data-row]") ?? (at.matches("button, a, [role]") ? at : at.parentElement!));
    row.scrollIntoView({ block: at.matches("h2") ? "start" : "center" });
    const control = row.matches("button, a, input, select")
      ? row
      : (["[role=switch]:enabled", '[tabindex="0"]:not(:disabled)', "button:enabled:not([tabindex='-1']), input:enabled, select:enabled"].map((c) => row.querySelector<HTMLElement>(c)).find((c) => c) ?? row);
    if (control === row && !row.matches("button, a, input, select")) row.tabIndex = -1;
    control.focus({ preventScroll: true });
    row.dataset.found = "";
    setTimeout(() => delete row.dataset.found, 2_400);
  };
  requestAnimationFrame(look);
}
