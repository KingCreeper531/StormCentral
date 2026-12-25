import { inTime } from "./in-time";

/** The code that reads the National Weather Service's answer; null when it doesn't come. Asked for ahead, so an outage of ours too finds it here. */
export const nwsGrid = inTime(() => import("./nws-grid"));
