/** The browser's or the phone's Back closes something that lies over the page, before it leaves the page. */
const MARK = "closes";
const marked = () => !!(window.history.state as Record<string, unknown> | null)?.[MARK];

/**
 * Puts a step in to go back to. `close` runs when somebody does. What's given back is for when it was closed another way:
 * it takes the step out again, unless somebody has gone on to another page since.
 */
export function backCloses(close: () => void): () => void {
  window.history.pushState({ ...(window.history.state as object | null), [MARK]: true }, "");
  let there = true;
  const back = () => {
    if (!there || marked()) return;
    there = false;
    window.removeEventListener("popstate", back);
    close();
  };
  window.addEventListener("popstate", back);
  return () => {
    if (!there) return;
    there = false;
    window.removeEventListener("popstate", back);
    if (marked()) window.history.back();
  };
}
