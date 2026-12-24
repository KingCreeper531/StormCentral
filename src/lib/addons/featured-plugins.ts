/** The plugins among the add-ons made for Storm Central (./featured has the themes too): every page checks the ones that are switched on against these. */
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
