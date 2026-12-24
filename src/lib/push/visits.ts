/** When the hint about warnings on an iPhone is due (components/alerts/push-hint.tsx): once each, and never on a first visit. */
const [SEEN, HERE, SHOWN] = ["stormcentral:visited", "stormcentral:this-visit", "stormcentral:push-hint"];

type Kind = "steps" | "button";

/** Counts this visit; whether there was one before it. Asked again during the same visit, the answer stays. */
function beenBefore(): boolean {
  const here = sessionStorage.getItem(HERE);
  if (here) return here === "again";
  const again = localStorage.getItem(SEEN) != null;
  sessionStorage.setItem(HERE, again ? "again" : "first");
  localStorage.setItem(SEEN, "1");
  return again;
}

export function noteVisit() {
  try {
    beenBefore();
  } catch {
    /* No storage: the hint never comes. */
  }
}

export function hintDue(kind: Kind): boolean {
  try {
    const before = beenBefore();
    // Whoever opens it from the Home Screen has been here before, in Safari, which keeps its storage to itself.
    return !localStorage.getItem(`${SHOWN}:${kind}`) && (kind === "button" || before);
  } catch {
    return false;
  }
}

export function noteHint(kind: Kind) {
  try {
    localStorage.setItem(`${SHOWN}:${kind}`, "1");
  } catch {
    /* It comes again. */
  }
}
