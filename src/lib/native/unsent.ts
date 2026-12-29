/**
 * What somebody has begun to write and not sent: a report, a comment, their profile. The desktop app puts the page away a
 * minute after its window is closed to the tray, and that would be lost with it. So as long as there is any, the page takes
 * back the note without which it stays (watch-note.ts).
 */
type Field = HTMLTextAreaElement | HTMLInputElement;

/** Where somebody writes, or a picture they picked. Not a search, nor a setting. */
export const isWritten = (el: { tagName?: string; type?: string; getAttribute?(name: string): string | null } | null): boolean =>
  el?.tagName === "TEXTAREA" || (el?.tagName === "INPUT" && (el.type === "file" || (el.type === "text" && el.getAttribute?.("role") !== "combobox" && el.getAttribute?.("role") !== "searchbox")));

/** Still in the page, and not empty. Of a picture the form itself keeps hold, so its field being there is enough. */
export const isUnsent = (el: Pick<Field, "isConnected" | "type" | "value">): boolean => el.isConnected && (el.type === "file" || el.value.trim() !== "");

const LOOK_MS = 2_000;

/** Tells when there begins to be some, and when there's none left. Until the function it gives back is called. */
export function watchUnsent(tell: (is: boolean) => void): () => void {
  const fields = new Set<Field>();
  let timer: ReturnType<typeof setInterval> | undefined;
  const look = () => {
    for (const el of fields) if (!isUnsent(el)) fields.delete(el);
    if (fields.size || !timer) return;
    clearInterval(timer);
    timer = undefined;
    tell(false);
  };
  const typed = ({ target }: Event) => {
    const el = target as Field;
    if (!isWritten(el) || !isUnsent(el)) return;
    fields.add(el);
    if (timer) return;
    timer = setInterval(look, LOOK_MS);
    tell(true);
  };
  document.addEventListener("input", typed, true);
  document.addEventListener("change", typed, true);
  return () => {
    document.removeEventListener("input", typed, true);
    document.removeEventListener("change", typed, true);
    clearInterval(timer);
  };
}
