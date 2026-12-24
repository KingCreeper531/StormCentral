import { create } from "zustand";

/** The radar whose newest scan shows the ground (components/radar/sick-radar-note.tsx finds out): it has no estimate of the next hour. */
export const useSickNow = create<{ icao: string | null }>(() => ({ icao: null }));
