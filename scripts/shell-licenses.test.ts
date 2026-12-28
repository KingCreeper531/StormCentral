import { describe, expect, it } from "vitest";
// @ts-expect-error a script without types
import { isFree } from "./shell-licenses.mjs";

describe("the licences of the desktop shell's packages", () => {
  it("takes one of several, and needs all of what goes together", () => {
    for (const ok of ["MIT", "MIT OR Apache-2.0", "MIT/Apache-2.0", "(MIT OR Apache-2.0) AND Unicode-3.0", "GPL-3.0 OR MIT", "Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT", "0BSD OR MIT OR Apache-2.0"]) expect([ok, isFree(ok)]).toEqual([ok, true]);
    for (const no of ["", "GPL-3.0", "MIT AND GPL-3.0", "(MIT OR GPL-3.0) AND LicenseRef-Own", "Commercial"]) expect([no, isFree(no)]).toEqual([no, false]);
  });
});
