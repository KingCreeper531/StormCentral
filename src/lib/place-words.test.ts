import { describe, expect, it } from "vitest";
import { tidyName } from "./place-words";

describe("tidyName", () => {
  it.each([
    ["MOORE HS", "Moore HS"],
    ["ST. JOHN'S ACADEMY", "St. John's Academy"],
    ["P.S. 321 WILLIAM PENN", "P.S. 321 William Penn"],
    ["PS 5 AND IS 318", "PS 5 and IS 318"],
    ["THIS IS ME", "This Is Me"],
    ["SCHOOL OF THE ARTS", "School of the Arts"],
    ["THE OAKS MHP LLC", "The Oaks MHP LLC"],
    ["MCKINLEY EL/O'NEAL-SMITH", "McKinley El/O'Neal-Smith"],
    ["12TH STREET EL II", "12th Street El II"],
    ["ESCUELA MUÑOZ RIVERA", "Escuela Muñoz Rivera"],
  ])("%s", (shouted, name) => expect(tidyName(shouted)).toBe(name));
  it("leaves a written name alone", () => {
    for (const n of ["Will Rogers World", "KIPP Reach", "deSoto Elementary"]) expect(tidyName(n)).toBe(n);
  });
});
