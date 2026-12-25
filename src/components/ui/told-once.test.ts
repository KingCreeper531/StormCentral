import { expect, it } from "vitest";
import { AGAIN_MS, dueNotes, type OnceNote } from "./told-once";

const striped: OnceNote = { about: "striped", text: "Striped." };
const edge: OnceNote = { about: "edge", text: "Past the edge." };

it("tells each thing once, however often it goes and comes, and again only after half an hour", () => {
  const told = new Map<string, number>();
  expect(dueNotes([striped], told, 0)).toBe("Striped.");
  for (let s = 10; s < 1200; s += 10) expect(dueNotes(s % 20 ? [striped] : [], told, s * 1000)).toBe("");
  // Another thing is news, the first one isn't told with it once more. In shorter words it's the same thing.
  expect(dueNotes([striped, edge], told, 1_200_000)).toBe("Past the edge.");
  expect(dueNotes([{ ...striped, text: "Unknown." }], told, 1_300_000)).toBe("");
  expect(dueNotes([striped], told, AGAIN_MS)).toBe("Striped.");
});
