import { describe, expect, it } from "vitest";
import { translator } from "@/lib/i18n/core";
import { noTimeLabel } from "./radar-timeline";

describe("what stands in for the time without scans", () => {
  it("says whose fault it is: the connection's, no radar there, or none came", () => {
    const label = (unavailable: Parameters<typeof noTimeLabel>[0]["unavailable"], isLoading = false) => noTimeLabel({ unavailable, isLoading }, translator("en"));
    expect(label("offline")).toBe("Offline");
    expect(label("nowhere")).toBe("No radar");
    expect(label("failed")).toBe("No scans");
    expect(label("unknown")).toBe("Radar unavailable");
    expect(label(null, true)).toBe("Loading scans");
  });
});
