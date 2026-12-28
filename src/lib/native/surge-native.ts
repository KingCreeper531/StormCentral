import { askSurge, prover, type SurgeSource, type Tile } from "../surge/model";
import { pixels } from "./flood-native";

const prove = prover(pixels);

/** The surge maps in the Android app, which has no server: the phone asks NOAA itself and reads the picture the same way. */
export const nativeSurge = (source: SurgeSource, tile: Tile) => prove(source).then(() => askSurge(source, tile, pixels));
