/** The radar's map has started (./radar-map-code). Apart from that: the app's shell waits for it, and mustn't have that code. */
export let came = () => {};
/** Once it's here. Asks for nothing: the page itself says when that code may start. */
export const radarMapCame = new Promise<void>((ok) => (came = ok));
