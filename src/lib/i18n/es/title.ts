import { ES } from "./index";

const SITE = " · Storm Central";

/**
 * The page's title in Spanish: Next writes it in English, as search engines read it, and a screen reader says it first.
 * Comes with the Spanish words, and follows the page and the language as they change.
 */
export function keepTitle(doc: Document = document) {
  let last = ["", ""];
  const look = () => {
    const now = doc.title;
    if (doc.documentElement.lang !== "es") {
      if (now && now === last[1] && now !== last[0]) doc.title = last[0]!;
      return;
    }
    const name = now.endsWith(SITE) ? now.slice(0, -SITE.length) : now;
    if (!ES[name] || ES[name] === name) return;
    last = [now, ES[name] + now.slice(name.length)];
    doc.title = last[1]!;
  };
  new MutationObserver(look).observe(doc.documentElement, { subtree: false, attributes: true, attributeFilter: ["lang"] });
  new MutationObserver(look).observe(doc.head, { subtree: true, childList: true, characterData: true });
  look();
}
