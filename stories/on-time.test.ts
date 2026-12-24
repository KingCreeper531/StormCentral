import { describe, expect, it } from "vitest";
import { alreadyOut } from "./on-time";

const MORNING = "25 11 * * *";
const EVENING = "25 22 * * *";
const out = (updated: string, cron: string, now: string) => alreadyOut(updated, cron, Date.parse(now));

describe("GitHub's late schedule", () => {
  it("stands down when the timer has the stories out", () => {
    expect(out("2026-12-23T11:27:00Z", MORNING, "2026-12-23T18:04:00Z")).toBe(true);
    expect(out("2026-12-23T22:27:00Z", EVENING, "2026-12-24T02:35:00Z")).toBe(true);
  });
  it("does in summer too, when the timer is an hour ahead", () => {
    expect(out("2027-07-04T10:27:00Z", MORNING, "2027-07-04T15:00:00Z")).toBe(true);
    expect(out("2027-07-04T21:27:00Z", EVENING, "2027-07-05T01:00:00Z")).toBe(true);
  });
  it("writes them when the timer didn't, also after a late run before", () => {
    expect(out("2026-12-22T22:27:00Z", MORNING, "2026-12-23T18:04:00Z")).toBe(false);
    expect(out("2026-12-23T18:06:00Z", EVENING, "2026-12-24T02:35:00Z")).toBe(false);
  });
  it("writes them when it can't tell", () => {
    expect(out("", MORNING, "2026-12-23T18:04:00Z")).toBe(false);
    expect(out("2026-12-23T11:27:00Z", "", "2026-12-23T18:04:00Z")).toBe(false);
  });
});
