import { expect, it } from "vitest";
import { sentencesOf } from "./now";

it("a new line only where a new sentence begins, not behind a Spanish hour", () => {
  for (const one of ["Nieve fuerte desde la 1 a.m. del jueves, lluvia helada desde las 8 a.m.", "Lluvia helada desde la 1 a.m. CST del jueves.", "Lluvia helada desde las 6 a.m. GMT+1 del jueves.", "Lluvia desde las 5 p.m. y nieve."]) expect(sentencesOf(one)).toEqual([one]);
  expect(sentencesOf("Lluvia helada desde cerca de las 6 a.m. Baja a 23° para las 6 a.m.")).toEqual(["Lluvia helada desde cerca de las 6 a.m.", "Baja a 23° para las 6 a.m."]);
  expect(sentencesOf("Light snow at St. John's airport, 9 mi away. Freezing rain from 3 AM NST. 30° by 5 PM.")).toEqual(["Light snow at St. John's airport, 9 mi away.", "Freezing rain from 3 AM NST.", "30° by 5 PM."]);
  for (const one of ["Rain at Ft. Worth airport.", "Snow at Mt. Pocono airport.", "Rain at J. Smith airport."]) expect(sentencesOf(one)).toEqual([one]);
  expect(sentencesOf("Dry and sunny all day. 72° by 3 PM.")).toEqual(["Dry and sunny all day.", "72° by 3 PM."]);
  expect(sentencesOf("Snow now. -2° by 3 PM. Áreas de lluvia.")).toEqual(["Snow now.", "-2° by 3 PM.", "Áreas de lluvia."]);
});
