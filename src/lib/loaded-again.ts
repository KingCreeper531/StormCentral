import { scrollBack } from "./put-view";
import { forgetTried, withoutVersion } from "./version-param";

/** After the page has loaded itself again for a newer version (lib/newer-version.ts): its address and its place on the page are as they were. */
export function loadedAgain(): void {
  history.replaceState(history.state, "", withoutVersion(location.href));
  scrollBack();
  // At once: somebody may be gone again before the page begins to watch for the next version.
  forgetTried(process.env.NEXT_DEPLOYMENT_ID);
}
