/** The plugins among the add-ons made for Storm Central (./featured has the themes too): the ones somebody has are checked against these once the page is there (store/addons-store). */
import pluginRainfall from "../../../examples/addons/plugins/rainfall/stormcentral.json";
import pluginWildfires from "../../../examples/addons/plugins/wildfires/stormcentral.json";
import pluginEarthquakes from "../../../examples/addons/plugins/earthquakes/stormcentral.json";
import pluginBoundaries from "../../../examples/addons/plugins/boundaries/stormcentral.json";
import pluginEarthViews from "../../../examples/addons/plugins/earth-views/stormcentral.json";
import { GITHUB_REPO } from "../platform";
import { parseAddon, type PluginAddon } from "./manifest";

const RAW = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/examples/addons`;
const PAGE = `https://github.com/${GITHUB_REPO}/tree/main/examples/addons`;

/** A bundled add-on, as installing it by link would read it. */
export function load<T>(path: string, json: unknown): T[] {
  try {
    return [parseAddon(json, { id: `${RAW}/${path}/stormcentral.json`, homepage: `${PAGE}/${path}` }) as T];
  } catch {
    return [];
  }
}

export const FEATURED_PLUGINS: PluginAddon[] = [
  ...load<PluginAddon>("plugins/rainfall", pluginRainfall),
  ...load<PluginAddon>("plugins/wildfires", pluginWildfires),
  ...load<PluginAddon>("plugins/earthquakes", pluginEarthquakes),
  ...load<PluginAddon>("plugins/boundaries", pluginBoundaries),
  ...load<PluginAddon>("plugins/earth-views", pluginEarthViews),
];

/** "1.10.0" > "1.9.2"; a missing version is the oldest. */
export function newerVersion(a: string | null, b: string | null): boolean {
  const parts = (v: string | null) => (v ?? "").split(".").map((n) => parseInt(n, 10) || 0);
  const x = parts(a);
  const y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/** A bundled plugin installed from an older version of the app: the bundled manifest replaces it (layers may have moved or changed). */
export function withBundled(p: PluginAddon): PluginAddon {
  const bundled = FEATURED_PLUGINS.find((f) => f.id === p.id);
  return bundled && newerVersion(bundled.version, p.version) ? { ...p, ...bundled } : p;
}
