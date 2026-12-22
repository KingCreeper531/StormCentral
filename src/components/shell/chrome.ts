/**
 * Layout constants shared by the page shells, so the content column clears
 * the fixed frame on every breakpoint. The rail needs nothing here: the body
 * itself is padded by `--rail-w` (globals.css).
 */

/** Side gutter: 16 px on phones, 24 px from sm, and never under a landscape notch (`--safe-l` is 0 beside the rail, which covers it). */
export const GUTTER =
  "pl-[max(1rem,var(--safe-l))] pr-[max(1rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,var(--safe-l))] sm:pr-[max(1.5rem,env(safe-area-inset-right))]";

/** Vertical padding that clears the phone top bar or the place bar, and (on phones) the bottom tab bar. */
export const PAGE_PAD =
  "pt-[calc(var(--topbar-h)_+_16px)] pb-[calc(var(--tabbar-h)_+_24px)] sm:pt-[calc(var(--topbar-h)_+_24px)] md:pb-10";
