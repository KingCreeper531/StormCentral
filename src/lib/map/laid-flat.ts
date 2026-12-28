/** Whether the person laid the radar's 3D map flat: then it opens flat the next time too, on this device. */
const KEY = "stormcentral:3d-flat";

export function laidFlat(): boolean {
  try {
    return localStorage.getItem(KEY) != null;
  } catch {
    return false;
  }
}

export function layFlat(flat: boolean) {
  try {
    if (flat) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // It opens as 3D does, then.
  }
}
