type OwnMap = typeof import("./own-map-protocol");

let coming: Promise<OwnMap> | null = null;
/**
 * The code of the app's own map (lib/own-map): its style and where its tiles come from. Only where that map is on
 * (own-map/switch); then the page's first script asks for it already (shell/mode-parts), beside the open mode's code.
 */
export const loadOwnMap = (): Promise<OwnMap> =>
  (coming ??= import("./own-map-protocol").catch((err: unknown) => {
    coming = null; // the next map asks again
    throw err;
  }));
