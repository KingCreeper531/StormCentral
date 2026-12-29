// @ts-check
/** Longer than Windows waits for its programs at a sign-out. */
const CALLED_OFF_MS = 60_000;

/** Whether the app is about to end: then closing isn't turned into hiding, nothing is asked twice, and the page isn't put away. */
export function createLeaving() {
  let is = false;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  return {
    is: () => is,
    /** It ends. */
    now() {
      clearTimeout(timer);
      timer = undefined;
      is = true;
    },
    /** Windows asks whether the session may end. That can be called off, and nobody says so: if the app is still there after a minute, it stays. */
    perhaps() {
      if (is && !timer) return;
      clearTimeout(timer);
      is = true;
      timer = setTimeout(() => {
        timer = undefined;
        is = false;
      }, CALLED_OFF_MS);
    },
  };
}
