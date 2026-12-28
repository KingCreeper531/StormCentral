/** What a place by GPS is called while nobody knows its town. Right only for whoever is there, so it goes into no link. */
export const NAMELESS = "My location";

/** The same fix of the phone, also after a sync or the storage made a new object of it. */
export const isSameFix = (a: { lat: number; lon: number; source: string }, b: { lat: number; lon: number; source: string }) => a.lat === b.lat && a.lon === b.lon && a.source === b.source;
