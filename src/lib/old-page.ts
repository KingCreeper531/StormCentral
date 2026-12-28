/** What's known of this page, as small as it can be: it's in every page's first load. */
export const page = {
  /** It's from a version of the app whose files our server no longer has: a part of it can't be had any more. */
  old: false,
  /** It's to say that a red warning is on, and can't, as the code for that is gone. There loading it again matters most. */
  cannotWarn: false,
  /** The page tells of a warning to act on now, by whichever list (shell/warning-in-view.tsx), or can't be sure that there's none. */
  warned: false as boolean | "unsure",
};
