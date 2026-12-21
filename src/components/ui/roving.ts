import type { KeyboardEvent } from "react";

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Keys inside a tab list or radio group, which Tab enters only once: the
 * arrows (and Home, End) move to the next option that isn't disabled, wrapping
 * around, and pick it.
 */
export function onRovingKey(e: KeyboardEvent<HTMLElement>, role: "tab" | "radio") {
  const step = STEP[e.key];
  if ((step == null && e.key !== "Home" && e.key !== "End") || e.altKey || e.ctrlKey || e.metaKey) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLElement>(`[role=${role}]:not(:disabled)`)];
  const at = items.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  const next = items[e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (at + step! + items.length) % items.length]!;
  if (next === items[at]) return;
  next.focus();
  next.click();
}
