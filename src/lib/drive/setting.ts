/**
 * Whether this build has the weather along a drive (/drive). It needs our own forecast (lib/own-forecast) and the drive
 * server beside it, so it's off without either setting, and then the page isn't there at all.
 */
export const DRIVES = process.env.NEXT_PUBLIC_DRIVES === "on" && /^(stand-in|choice|all)$/.test(process.env.NEXT_PUBLIC_OWN_FORECAST_FOR ?? "");
