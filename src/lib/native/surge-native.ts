import { surgeAsker } from "../surge/model";
import { pixels } from "./flood-native";

/** The surge maps in the Android app, which has no server: the phone asks NOAA itself and reads the picture the same way. */
export const nativeSurge = surgeAsker(pixels);
