/** What the flood zones' patterns mean. The map draws the patterns only once this is there. */
export const floodKey = () => import("./flood-key").then((m) => m.FloodKey);
