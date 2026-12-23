"use client";

import { createContext } from "react";
import type { ModeId } from "@/modes/registry";

/**
 * The mode the data below is loaded as, where that isn't the app's current
 * one. Broadcast mode is a page of its own and can be opened from any mode,
 * so on air everything refreshes as on the radar, whatever was open before.
 */
export const PollAs = createContext<ModeId | null>(null);
