import { describe, expect, it } from "vitest";
import { readAlerts } from "../alerts";
import checks from "./server-list-checks.json";

/** The same file is what Android's ServerListTest reads: it holds that both forms are told alike. */
describe("our server's form of the weather service's warnings", () => {
  it.each(checks.warnings)("is as Android's test has it: $name", ({ nws, ours }) => {
    const { alerts, unread } = readAlerts([nws], Date.parse(checks.now));
    expect(unread).toEqual([]);
    expect(JSON.parse(JSON.stringify(alerts))).toEqual([ours]);
  });
});
