import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import type { WorldSourceNow } from "@/lib/world/answers";
import { sourceOf } from "@/lib/world/sources";
import { SourceCredit } from "./warning-item";

/** Word for word, for that's what their terms want. */
const shown = (id: string, lists = false) => renderToStaticMarkup(createElement(SourceCredit, { source: sourceOf(id) as unknown as WorldSourceNow, lists }));

it("New Zealand's sentence stands with its warnings, no smaller than these and in its own language, and another in the list of sources", () => {
  const [beside, listed] = [shown("nz"), shown("nz", true)];
  expect(beside).toContain("This information is made freely available by MetService. Despite this, MetService is not associated with, and does not endorse, Storm Central or have involvement in how this information is presented.");
  expect(listed).toContain("This app incorporates information made freely available by MetService. Despite this, MetService is not associated with, and does not endorse, Storm Central or how this app uses MetService information.");
  for (const html of [beside, listed]) expect(html).toMatch(/^<p lang="en" class="text-sm [^"]*">.*<\/p><p class="text-xs /);
});

it("Costa Rica's is its credit; nobody else has a sentence", () => {
  expect(shown("cr")).toContain("Información elaborada por Instituto Meteorológico Nacional. Ministerio de Ambiente y Energía, ");
  expect(shown("no")).not.toContain("text-sm");
});
