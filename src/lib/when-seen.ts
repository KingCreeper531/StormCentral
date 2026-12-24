/** Calls `then` after `ms`, or, when nobody has the page in front of them at that moment, that long after they do. Returns how to call it off. */
export function whenSeen(then: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const seen = () => {
    clearTimeout(timer);
    if (document.visibilityState !== "visible") return;
    timer = setTimeout(() => {
      if (document.visibilityState !== "visible") return; // away again: the next time
      document.removeEventListener("visibilitychange", seen);
      then();
    }, ms);
  };
  document.addEventListener("visibilitychange", seen);
  seen();
  return () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", seen);
  };
}
