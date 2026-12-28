/**
 * What a screen shows that neither its address nor the settings hold (the radar map's view, the open tab), kept for when
 * the page loads itself again for a newer version of the app (lib/newer-version.ts).
 */
export const VIEW_KEY = "stormcentral:view";

let look: (() => object | null) | null = null;

/** For the screen that's open: `f` gives what it wants to have back, or null while somebody is in the middle of something. */
export function keepView(f: () => object | null): () => void {
  look = f;
  return () => {
    if (look === f) look = null;
  };
}

const held = new Set<object>();
/** While something would be lost that nobody sees at the moment (a report that was begun and put away), the page stays. */
export function holdPage(): () => void {
  const it = {};
  held.add(it);
  return () => void held.delete(it);
}

export const viewNow = (): object | null => (held.size ? null : look ? look() : {});
