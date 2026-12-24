/** Placeholder until the accuracy test has chosen the corrections. °C and m/s; `ahead` in days from today. */
export const highOf = (_ahead: number, own: number | null, hours: number) => own ?? hours;
export const lowOf = (_ahead: number, _own: number | null, hours: number) => hours;
export const windOf = (_ahead: number, hours: number) => hours;
export const gustOf = (_ahead: number, hours: number) => hours;
