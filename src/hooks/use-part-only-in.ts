"use client";

import { useSyncExternalStore } from "react";
import { usePart } from "./use-part";

const never = () => () => {};

/** A part for one kind of app only, going by `here` (which doesn't change): nothing of it loads anywhere else, and it isn't in the server's page. */
export const usePartOnlyIn = (here: () => boolean, load: () => Promise<React.ComponentType>) => usePart(load, useSyncExternalStore(never, here, () => false));
