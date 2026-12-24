"use client";

import { useSyncExternalStore } from "react";
import { thisDevice } from "@/lib/push/device";

const noSubscribe = () => () => {};
const onServer = () => "no" as const;

/** What this browser can do about warnings while it's closed (lib/push/device); "no" until the page runs. */
export const useThisDevice = () => useSyncExternalStore(noSubscribe, thisDevice, onServer);
