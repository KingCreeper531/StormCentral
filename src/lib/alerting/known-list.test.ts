import { expect, it } from "vitest";
import * as noneOut from "../none-out";
import { BESIDE_KM } from "./known-list";

it("calls the same distance beside the place as the page does", () => {
  expect(BESIDE_KM).toBe(noneOut.BESIDE_KM);
});
