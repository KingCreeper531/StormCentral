import { expect, it } from "vitest";
import { safeNext } from "./safe-next";

it("goes on only to a page of this site", () => {
  for (const [next, to] of [
    ["/community?tab=top#x", "/community?tab=top#x"],
    ["/", "/"],
    [null, "/"],
    ["", "/"],
    ["https://evil.test/", "/"],
    ["//evil.test/", "/"],
    ["/\\evil.test", "/"],
    ["/\t/evil.test", "/"],
    ["/..//evil.test", "/"],
    ["/.//evil.test", "/"],
    ["/a/..//evil.test/x", "/"],
    ["javascript:alert(1)", "/"],
    [`/${"a".repeat(2000)}`, "/"],
  ] as const) {
    const got = safeNext(next);
    expect(got, String(next)).toBe(to);
    expect(new URL(got, "https://storm.test").origin).toBe("https://storm.test");
  }
});
