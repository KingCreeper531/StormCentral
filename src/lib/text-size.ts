/**
 * Larger letters for this device alone, on top of the browser's own or the phone's: that setting works too, and hardly
 * anybody finds it. globals.css has the sizes, and everything goes by them that goes by the browser's (rem).
 */
export const TEXT_SIZE_KEY = "stormcentral:text-size";
export const TEXT_SIZES = ["normal", "large", "larger"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** As the page has it: set before anything was drawn (lib/theme-boot). */
export const textSize = (): TextSize => TEXT_SIZES.find((s) => s === document.documentElement.dataset.text) ?? "normal";

export function setTextSize(size: TextSize) {
  if (size === "normal") delete document.documentElement.dataset.text;
  else document.documentElement.dataset.text = size;
  try {
    if (size === "normal") localStorage.removeItem(TEXT_SIZE_KEY);
    else localStorage.setItem(TEXT_SIZE_KEY, size);
  } catch {
    /* Storage full or blocked: until the page is closed. */
  }
}
