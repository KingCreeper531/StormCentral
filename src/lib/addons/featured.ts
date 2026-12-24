/**
 * Add-ons made for Storm Central (examples/addons), bundled so they install
 * with one tap and no network. Their ids are the GitHub raw URLs, the same as
 * installing them by link, so either way they replace each other.
 */

import themeNord from "../../../examples/addons/themes/nord/stormcentral.json";
import themeSky from "../../../examples/addons/themes/sky/stormcentral.json";
import themePaper from "../../../examples/addons/themes/paper/stormcentral.json";
import themeDracula from "../../../examples/addons/themes/dracula/stormcentral.json";
import themeSolarizedDark from "../../../examples/addons/themes/solarized-dark/stormcentral.json";
import themeSolarizedLight from "../../../examples/addons/themes/solarized-light/stormcentral.json";
import themeMidnight from "../../../examples/addons/themes/midnight/stormcentral.json";
import themeForest from "../../../examples/addons/themes/forest/stormcentral.json";
import themeSunset from "../../../examples/addons/themes/sunset/stormcentral.json";
import themeOcean from "../../../examples/addons/themes/ocean/stormcentral.json";
import themeHalloween from "../../../examples/addons/themes/halloween/stormcentral.json";
import themeHighContrast from "../../../examples/addons/themes/high-contrast/stormcentral.json";
import themeDotMatrix from "../../../examples/addons/themes/dot-matrix/stormcentral.json";
import themeDotMatrixLight from "../../../examples/addons/themes/dot-matrix-light/stormcentral.json";
import type { Translator } from "../i18n/core";
import { FEATURED_PLUGINS, load } from "./featured-plugins";
import type { ThemeAddon } from "./manifest";

export { FEATURED_PLUGINS };

export const FEATURED_THEMES: ThemeAddon[] = [
  ...load<ThemeAddon>("themes/sky", themeSky),
  ...load<ThemeAddon>("themes/nord", themeNord),
  ...load<ThemeAddon>("themes/paper", themePaper),
  ...load<ThemeAddon>("themes/dracula", themeDracula),
  ...load<ThemeAddon>("themes/solarized-dark", themeSolarizedDark),
  ...load<ThemeAddon>("themes/solarized-light", themeSolarizedLight),
  ...load<ThemeAddon>("themes/midnight", themeMidnight),
  ...load<ThemeAddon>("themes/forest", themeForest),
  ...load<ThemeAddon>("themes/sunset", themeSunset),
  ...load<ThemeAddon>("themes/ocean", themeOcean),
  ...load<ThemeAddon>("themes/high-contrast", themeHighContrast),
  ...load<ThemeAddon>("themes/dot-matrix", themeDotMatrix),
  ...load<ThemeAddon>("themes/dot-matrix-light", themeDotMatrixLight),
  ...load<ThemeAddon>("themes/halloween", themeHalloween),
];

const OURS = new Set([...FEATURED_THEMES, ...FEATURED_PLUGINS].map((a) => a.id));

/** An add-on's words in the person's language: the ones made for Storm Central are translated, anyone else's stay as their author wrote them. */
export const addonText = (id: string, text: string, t: Translator): string => (OURS.has(id) ? t(text) : text);
