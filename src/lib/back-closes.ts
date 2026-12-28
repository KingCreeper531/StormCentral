/** The browser's or the phone's Back closes something that lies over the page, before it leaves the page. */
const MARK = "closes";
/** How many such things lie over the page at this step of the history: each has its own number, from 1. */
const depth = () => {
  const n = (window.history?.state as Record<string, unknown> | null)?.[MARK];
  return typeof n === "number" ? n : 0;
};

/** One step back, and the address stays what it is: the page may have changed its own since the step was put in. */
function stepOut() {
  const { href } = window.location;
  const back = () => {
    window.removeEventListener("popstate", back);
    if (window.location.href !== href) window.history.replaceState(window.history.state, "", href);
  };
  window.addEventListener("popstate", back);
  window.history.back();
}

/**
 * Puts a step in to go back to. `close` runs when somebody does. What's given back is for when it was closed another way:
 * it takes the step out again, unless somebody has gone on to another page since.
 */
export function backCloses(close: () => void): () => void {
  const own = depth() + 1;
  window.history.pushState({ ...(window.history.state as object | null), [MARK]: own }, "");
  let there = true;
  const back = () => {
    if (!there || depth() >= own) return;
    there = false;
    window.removeEventListener("popstate", back);
    close();
  };
  window.addEventListener("popstate", back);
  return () => {
    if (!there) return;
    there = false;
    window.removeEventListener("popstate", back);
    if (depth() === own) stepOut();
  };
}

let leaving = false;
/** For a page that opens with nothing over it: a step left from before (it was loaded again, or somebody came back from another page) would take a Back that does nothing. */
export function dropOldStep() {
  if (leaving || !depth()) return;
  leaving = true;
  window.addEventListener("popstate", () => (leaving = false), { once: true });
  stepOut();
}
