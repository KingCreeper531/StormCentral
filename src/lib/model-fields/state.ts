import type { ModelGrid } from "./grid";

/** The model map's data and its time slider (hooks/use-model-field). */
export interface ModelFieldState {
  on: boolean;
  grid: ModelGrid | null;
  index: number;
  times: number[];
  /** Show hour `i` (stops playback). */
  setIndex: (i: number) => void;
  playing: boolean;
  togglePlay: () => void;
  isFetching: boolean;
  error: Error | null;
  retry: () => void;
}
const nothing = () => {};
/** Until somebody switches it on, and its code is there. */
export const MODEL_OFF: ModelFieldState = { on: false, grid: null, index: 0, times: [], setIndex: nothing, playing: false, togglePlay: nothing, isFetching: false, error: null, retry: nothing };
