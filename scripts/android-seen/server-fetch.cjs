/** Loaded before this version's server in the Android check: its questions to the National Weather Service go to the stand-in too. */
const real = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = String(input?.url ?? input);
  return url.startsWith("https://api.weather.gov/") ? real(url.replace("https://api.weather.gov", "http://127.0.0.1:8899/nws"), init ?? (typeof input === "object" && "headers" in input ? { headers: input.headers } : undefined)) : real(input, init);
};
