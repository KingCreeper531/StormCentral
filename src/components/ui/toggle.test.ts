import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Toggle } from "./toggle";

const draw = (waiting: string | null, noteId?: string) => renderToStaticMarkup(createElement(Toggle, { label: "Notify me", checked: true, onChange: () => {}, waiting, noteId }));
/** Which elements the switch stands in: in others React makes it anew, and the keyboard's focus is gone. */
const around = (html: string) => html.slice(0, html.indexOf("<button")).match(/<\/?\w+/g);

it("stays the same switch when its note comes, as after a refused permission", () => {
  expect(around(draw("Notifications are blocked."))).toEqual(around(draw(null)));
  expect(around(draw("Notifications are blocked.", "row"))).toEqual(around(draw(null, "row")));
});

it("says why it is off, not that it waits", () => {
  const off = renderToStaticMarkup(createElement(Toggle, { label: "Notify me", checked: false, onChange: () => {}, waiting: "Waiting", why: "Blocked" }));
  expect(off).toMatch(/aria-checked="false" aria-describedby.*>Blocked<\/div>/);
  expect(off).not.toContain("Waiting");
  expect(off).not.toContain("shadow-[inset"); // hollow: on, and waiting
});

it("has the note's place there before the note, so that it's read out, and only of the one that was pressed", () => {
  expect(draw(null)).toMatch(/<div id="[^"]+" aria-live="off"><\/div>/);
  expect(draw("Notifications are blocked.")).toMatch(/aria-describedby="([^"]+)".*<div id="\1" aria-live="off"[^>]*>Notifications are blocked\.<\/div>/);
});
