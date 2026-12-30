import { expect, it } from "vitest";
import "@/lib/i18n/all";
import { translator } from "@/lib/i18n/core";
import { ownCredit } from "./credits";

/** What an exported picture has of it (map/credits.ts): the words without the links. */
const words = (lang: "en" | "es") => ownCredit("singapore", translator(lang)).replace(/<[^>]*>/g, "");

it("names Singapore's license with its address also where there's no link", () => {
  expect(words("en")).toBe("Radar in Singapore: contains information from Weather Radar Images of the National Environment Agency (data.gov.sg), made available under the terms of the Singapore Open Data Licence version 1.0 (data.gov.sg/open-data-licence), cleaned and recolored");
  expect(words("es")).toMatch(/^Radar en Singapur: contiene información de .*\(data\.gov\.sg\/open-data-licence\), limpiado y recoloreado$/);
});
