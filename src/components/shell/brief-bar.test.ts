import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { nameInPanel } from "./brief-bar";
import { BarButton, type BarWords } from "./warning-in-view";

const words: BarWords = { id: "a", level: "red", title: "Take cover now", words: "Tornado Warning until 5:30 PM", parts: { name: "Tornado Warning", until: "until 5:30 PM" } };
const drawn = (bar: BarWords, brief: boolean) => renderToStaticMarkup(createElement(BarButton, { bar, brief, onPress: () => {}, leads: "What to do now" }));
const heard = (html: string) => html.replace(/<[^>]+>/g, "");
const seen = (html: string) => heard(html.replace(/<span class="sr-only">[^<]*<\/span>/g, ""));

describe("the slim bar in very large letters", () => {
  it("says what to do and until when; a screen reader hears the same as ever, once", () => {
    expect(seen(drawn(words, true))).toBe("Take cover nowuntil 5:30 PM");
    expect(heard(drawn(words, true))).toBe(heard(drawn(words, false)));
    expect(heard(drawn(words, true)).match(/Tornado Warning/g)).toHaveLength(1);
  });

  it("keeps all its words where there's no name to leave out", () => {
    const beside: BarWords = { ...words, parts: undefined, title: "Tornado Warning right beside Wichita", words: "until 5:30 PM" };
    expect(drawn(beside, true)).toBe(drawn(beside, false));
  });
});

describe("whether Radar's closed panel shows the name", () => {
  afterEach(() => vi.unstubAllGlobals());
  /** The name's one line is at 460 to 500 px, a small phone's tab bar at 504. `over`: the foot of what lies over it from above. */
  const shows = ({ says = "Flash Flood Warning", open = false, over = 249, top = 460, name = "Flash Flood Warning" } = {}) => {
    const line = {};
    const at = (y: number) => (y > over && y < 504 ? { closest: () => line } : { closest: () => null });
    const span = { textContent: says, classList: { contains: () => false } };
    const heardOnly = { textContent: `${name} until 5`, classList: { contains: () => true } };
    const sheet = { querySelector: () => ({ getAttribute: () => String(open) }), querySelectorAll: () => [span, heardOnly] };
    vi.stubGlobal("document", {
      querySelector: () => sheet,
      createRange: () => ({ selectNodeContents: () => {}, getClientRects: () => [{ left: 34, right: 200, width: 166, top, bottom: top + 40, height: 40 }] }),
      elementFromPoint: (_: number, y: number) => at(y),
    });
    return nameInPanel(name);
  };

  it("only all of it, and only while the panel is closed", () => {
    expect(shows()).toBe(true);
    expect(shows({ open: true })).toBe(false);
    // Another warning's, as with a tornado beside the place and one far off.
    expect(shows({ says: "Tornado Warning" })).toBe(false);
    // Under the bar, or half of it below the tab bar.
    expect(shows({ over: 470 })).toBe(false);
    expect(shows({ top: 480 })).toBe(false);
  });
});
