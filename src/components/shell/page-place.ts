"use client";

import { useEffect } from "react";
import { create } from "zustand";

/** The place a page is about when it isn't the selected one: the top says that one, or it would name another than the page's numbers are for. */
export const usePagePlace = create<{ name: string | null }>(() => ({ name: null }));

/** For as long as the page is there. Null when it's about the selected place. */
export function useShowsPlace(name: string | null) {
  useEffect(() => {
    usePagePlace.setState({ name });
    return () => usePagePlace.setState({ name: null });
  }, [name]);
}
