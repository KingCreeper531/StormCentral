/**
 * What Android's last check came to, in the person's language. The app hands over codes and numbers (CheckResult.java);
 * one from before December 2026 an English sentence, which is read back into them. last-checks.json holds both to the
 * same answers.
 */
import type { Translator } from "../i18n/core";
import type { NativeAlertsStatus } from "./storm-alerts";

interface LastCheck {
  /** Why nothing was checked. */
  not?: string;
  error?: string;
  /** Places to check, and those whose warnings could be asked for. */
  watched?: number;
  known?: number;
  /** In effect there, of the kinds somebody chose: about the others it says nothing. */
  warnings?: number;
  sent?: number;
  problems?: { what?: string; place?: string }[];
}

const NOT: Record<string, string> = {
  unsaved: "waiting for the app to save your settings",
  off: "notifications are off in Storm Central",
  blocked: "Android is blocking Storm Central's notifications",
};
const FAILED: Record<string, string> = {
  notCovered: "the National Weather Service doesn't cover {place}",
  warnings: "warnings for {place} failed",
  lightning: "the lightning check failed",
  spotter: "spotter reports failed",
  briefing: "the morning briefing failed",
  rain: "the rain check failed",
  storms: "the storm check failed",
  activity: "news about your reports failed",
};
/** The old sentences' parts, as the app wrote them. */
const OLD_FAILED: [RegExp, string][] = [
  [/^the NWS doesn't cover (.+)$/, "notCovered"],
  [/^warnings for (.+) failed$/, "warnings"],
  [/^lightning check failed$/, "lightning"],
  [/^spotter reports failed$/, "spotter"],
  [/^morning briefing failed$/, "briefing"],
  [/^rain check failed$/, "rain"],
  [/^storm check failed$/, "storms"],
  [/^report activity failed$/, "activity"],
];
const OLD = /^(?:(no places to watch)|(no warnings could be checked)|(?:no active warnings|(\d+) active warnings?) for (\d+) places?)(?:, (\d+) notifications? sent)?(?:\. (.+;))?$/;

function fromSentence(text: string): LastCheck | null {
  const not = Object.keys(NOT).find((k) => NOT[k] === text);
  if (not) return { not };
  if (text.startsWith("error: ")) return { error: text.slice(7) };
  const m = OLD.exec(text);
  if (!m) return null;
  const problems = (m[6] ?? "").split(/;\s*/).flatMap((part) => {
    for (const [is, what] of OLD_FAILED) {
      const found = is.exec(part);
      if (found) return [{ what, place: found[1] }];
    }
    return [];
  });
  return { watched: m[1] ? 0 : 1, known: Number(m[4] ?? 0), warnings: Number(m[3] ?? 0), sent: Number(m[5] ?? 0), problems };
}

function read({ lastCheck, lastResult }: Pick<NativeAlertsStatus, "lastCheck" | "lastResult">): LastCheck | null {
  if (!lastCheck) return lastResult ? fromSentence(lastResult) : null;
  try {
    const v = JSON.parse(lastCheck) as unknown;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

/** "none of the warnings you chose for 1 place; the rain check failed", or null when there is nothing it can say. */
export function lastCheckText(status: Pick<NativeAlertsStatus, "lastCheck" | "lastResult">, t: Translator): string | null {
  const c = read(status);
  if (!c) return null;
  if (c.not) return NOT[c.not] ? t(NOT[c.not]!) : null;
  if (c.error) return t("the check failed");
  const { watched, known = 0, warnings = 0, sent = 0 } = c;
  if (typeof watched !== "number") return null;
  const parts = [
    watched === 0
      ? t("no places to watch")
      : known === 0
        ? t("no warnings could be checked")
        : warnings === 0
          ? t.plural(known, "none of the warnings you chose for {n} place", "none of the warnings you chose for {n} places")
          : t.plural(known, "{warnings} for {n} place", "{warnings} for {n} places", { warnings: t.plural(warnings, "{n} active warning", "{n} active warnings") }),
  ];
  if (sent > 0) parts.push(t.plural(sent, "{n} notification sent", "{n} notifications sent"));
  for (const { what = "", place = "" } of Array.isArray(c.problems) ? c.problems : []) if (FAILED[what]) parts.push(t(FAILED[what]!, { place }));
  return parts.join("; ");
}
