import { whenSeen } from "../when-seen";

/** The graphics driver takes a moment to be back (as ./graphics has it). */
const TRIES_MS = [1_000, 3_000];

/**
 * A device said that it has no graphics for a map (./can-draw). That can be one bad moment (the driver starts anew, a
 * phone wakes up): it only counts after these tries, and is asked again whenever the page comes back into sight.
 */
export function askAgain(probe: () => boolean, tell: (has: boolean) => void) {
  let tries = 0;
  const back = () => {
    if (document.hidden || !probe()) return;
    document.removeEventListener("visibilitychange", back);
    tell(true);
  };
  const again = (): void => {
    const wait = TRIES_MS[tries++];
    if (wait != null) return void whenSeen(() => (probe() ? tell(true) : again()), wait);
    document.addEventListener("visibilitychange", back);
    tell(false);
  };
  again();
}
