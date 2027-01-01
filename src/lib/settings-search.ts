/**
 * Every setting on /settings, for the search above it: where it is and what else people call it. A test holds this list
 * against the settings themselves, so a new one can't be left out (settings-search.test.ts).
 */

import { fold, wordsOf } from "./fold";

export type SettingsTab = "general" | "alerts" | "account" | "addons" | "app";
/** Who sees a setting that isn't there for everyone. */
export type SettingFor = "android" | "desktop" | "signed-in" | "signed-out";

export interface SettingEntry {
  tab: SettingsTab;
  /** The heading it stands under. */
  section: string;
  /** Its own words on the page, as keys for `t`. The page is searched for them when someone picks it. */
  label: string;
  /** Other words for it, English and Spanish. */
  words?: string;
  /** The button that shows it, where it's folded away. */
  behind?: string;
  only?: SettingFor;
}

const MAP = { tab: "general", section: "Map style" } as const;
const UNIT = { tab: "general", section: "Units", behind: "Set each unit separately" } as const;
const NOTIFY = { tab: "alerts", section: "Notifications" } as const;
const MORE = { tab: "alerts", section: "More notifications" } as const;

export const SETTINGS_INDEX: readonly SettingEntry[] = [
  { tab: "general", section: "Appearance", label: "Language", words: "idioma english español spanish inglés translate traducir" },
  { tab: "general", section: "Appearance", label: "Text size", words: "large larger big bigger letters font zoom small eyes read grande letras letra fuente chica pequeña ojos leer" },
  { tab: "general", section: "Appearance", label: "Mode", words: "dark light black white night day theme system oscuro claro negro blanco noche día tema sistema" },
  { tab: "general", section: "Appearance", label: "Color theme", words: "colors look skin sky background colores apariencia cielo fondo" },

  { ...MAP, label: "Basemap", words: "dark light streets map background oscuro claro calles mapa fondo" },
  { ...MAP, label: "Living map", words: "snow night city lights rivers flood nieve noche luces ríos" },
  { ...MAP, label: "Terrain shading", words: "hillshade hills mountains relief elevation 3d cerros montañas relieve elevación" },
  { ...MAP, label: "3D terrain", words: "3d tilt mountains hills height elevation inclinar montañas cerros altura elevación" },
  { ...MAP, label: "3D buildings", words: "3d tilt houses towers skyscrapers city height windows night inclinar edificios casas torres rascacielos ciudad altura ventanas noche" },
  { ...MAP, label: "Shadows", words: "sun sunlight light shade buildings 3d sol luz sombra edificios" },
  { ...MAP, label: "Buttons to move the map", words: "arrows pan drag tremor finger flechas arrastrar temblor dedo mover" },
  { ...MAP, label: "Countries", words: "borders lines country color width fronteras líneas país" },
  { ...MAP, label: "States and provinces", words: "state borders lines color width fronteras líneas estado" },
  { ...MAP, label: "Counties", words: "county borders lines color width fronteras líneas condado" },
  { ...MAP, label: "Roads", words: "highways streets interstate color carreteras calles autopistas" },
  { ...MAP, label: "Streets and houses through the radar", words: "roads buildings neighborhood carreteras edificios barrio" },
  { ...MAP, label: "Cities and places", words: "city town names labels ciudad pueblo nombres etiquetas" },
  { ...MAP, label: "Road names", words: "highway numbers street labels carretera calle nombres etiquetas" },
  { ...MAP, label: "Rivers, lakes and seas", words: "water names labels agua nombres etiquetas" },
  { ...MAP, label: "Airports, parks and peaks", words: "names labels nombres etiquetas" },
  { ...MAP, label: "Label size", words: "text bigger larger smaller letters names texto grande pequeño letras nombres" },
  { ...MAP, label: "Water color", words: "lakes rivers ocean blue agua lagos ríos azul" },
  { ...MAP, label: "Land color", words: "ground background tierra fondo" },
  { ...MAP, label: "Parks, woods and land use", words: "green forest trees verde bosque árboles" },
  { ...MAP, label: "Buildings", words: "houses casas edificios" },

  { tab: "general", section: "Units", label: "Unit system", words: "us metric imperial custom métrico imperial" },
  { ...UNIT, label: "Temperature", words: "fahrenheit celsius degrees grados" },
  { ...UNIT, label: "Wind speed", words: "mph kmh knots m/s nudos" },
  { ...UNIT, label: "Pressure", words: "inhg hpa barometer millibars mb barómetro milibares" },
  { ...UNIT, label: "Distance", words: "miles kilometers km mi millas kilómetros" },
  { ...UNIT, label: "Rain and hail", words: "inches millimeters mm snow precipitation pulgadas milímetros nieve precipitación" },
  { ...UNIT, label: "Height and altitude", words: "feet meters ft pies metros" },

  { tab: "general", section: "Time", label: "Clock", words: "12-hour 24-hour military am pm hora militar" },
  { tab: "general", section: "Time", label: "Time zone", words: "timezone eastern central mountain pacific utc huso hora" },

  { tab: "general", section: "Location", label: "Follow me as I move", words: "gps my location travel driving tracking ubicación mi viaje" },
  { tab: "general", section: "Search radius", label: "Search radius", words: "how far miles nearby warnings reports gauges lejos millas cerca avisos reportes" },
  { tab: "general", section: "Professional mode", label: "Professional mode", words: "pro awips advanced panels avanzado paneles" },
  { tab: "general", section: "Broadcast mode", label: "Boot into Broadcast mode", words: "stream obs on air start tv transmitir al aire iniciar" },
  { tab: "general", section: "Broadcast mode", label: "Open Broadcast mode", words: "stream obs on air tv transmitir al aire" },

  { ...NOTIFY, label: "Notify me", words: "notifications alerts push warnings turn on off notificaciones alertas avisos activar" },
  { ...NOTIFY, label: "Also for the town I'm looking at", words: "place city current selected location my own home change watch lugar ciudad propio cambiar" },
  { ...NOTIFY, label: "Which alerts", words: "warnings watches advisories level avisos vigilancias advertencias nivel" },
  { ...NOTIFY, label: "Tornado", words: "tornado warning watch aviso" },
  { ...NOTIFY, label: "Severe thunderstorm", words: "storm hail warning watch tormenta granizo aviso" },
  { ...NOTIFY, label: "Flood and flash flood", words: "flooding rain warning watch lluvia aviso" },
  { ...NOTIFY, label: "Hurricane and tropical storm", words: "tropics warning watch trópico aviso" },
  { ...NOTIFY, label: "Winter storm, ice and cold", words: "snow blizzard freeze frost nieve ventisca helada" },
  { ...NOTIFY, label: "Heat", words: "hot temperature calor temperatura" },
  { ...NOTIFY, label: "High wind", words: "gusts ráfagas" },
  { ...NOTIFY, label: "Fire weather", words: "red flag wildfire bandera roja incendio" },
  { ...NOTIFY, label: "Everything else (fog, air quality, marine…)", words: "other dense smoke boat otros humo barco" },
  { ...NOTIFY, label: "My custom alerts", words: "rules thresholds own reglas umbral propias" },
  { ...NOTIFY, label: "Send a test notification", words: "try check works probar" },
  { ...NOTIFY, label: "Sound", words: "sonido ringtone volume mute silent loud vibrate noise tono volumen silencio vibrar ruido" },
  { ...MORE, label: "Rain starting soon", words: "snow minutes ahead nieve minutos" },
  { ...MORE, label: "Storms heading your way", words: "arrival hail rotation radar llegada granizo rotación" },
  { ...MORE, label: "Morning briefing", words: "daily forecast summary time diario pronóstico resumen hora" },
  { ...MORE, label: "Lightning nearby", words: "strikes thunder rayos truenos" },
  { ...MORE, label: "Nearby spotter reports", words: "community tornado hail comunidad granizo" },
  { ...MORE, label: "Activity on your reports", words: "comments confirms community comentarios comunidad" },
  { tab: "alerts", section: "Saved places", label: "Saved places", words: "home work add city favorites casa trabajo agregar ciudad favoritos" },
  { tab: "alerts", section: "Custom alerts", label: "Custom alerts", words: "threshold rule wind temperature above below umbral regla viento temperatura" },
  { tab: "alerts", section: "Practice", label: "Practice a tornado warning", words: "drill exercise test safe place shelter basement simulacro ejercicio refugio sótano" },
  { tab: "alerts", section: "Home-screen widgets", label: "Home-screen widgets", words: "widget android", only: "android" },

  { tab: "account", section: "Account", label: "Sign in", words: "login log in account register password sync delete profile entrar cuenta contraseña perfil borrar sincronizar", only: "signed-out" },
  { tab: "account", section: "Profile", label: "Profile", words: "name bio picture photo avatar username email sign out log out password nombre foto usuario correo salir contraseña", only: "signed-in" },
  { tab: "account", section: "Sync settings", label: "Sync settings on this device", words: "computer phone account computadora teléfono cuenta", only: "signed-in" },
  { tab: "account", section: "Storm chasing", label: "Share my location as a storm chaser", words: "live stream youtube map transmisión mapa", only: "signed-in" },
  { tab: "account", section: "Your other devices", label: "Sign out everywhere else", words: "log out devices sessions lost phone stolen cerrar sesión dispositivos teléfono perdido robado", only: "signed-in" },
  { tab: "account", section: "Delete account", label: "Delete account", words: "remove erase close borrar cerrar", only: "signed-in" },

  { tab: "addons", section: "Install from GitHub", label: "Install from GitHub", words: "add plugin theme download agregar complemento tema" },
  { tab: "addons", section: "Your plugins", label: "Your plugins", words: "layers extra maps capas mapas complementos" },
  { tab: "addons", section: "Your themes", label: "Your themes", words: "colors look colores" },
  { tab: "addons", section: "Make a theme", label: "Make a theme", words: "create own css editor gradient background design api crear tema propio degradado fondo diseño" },

  { tab: "app", section: "Updates", label: "Updates", words: "version check install new versión buscar instalar nueva" },
  { tab: "app", section: "Desktop app", label: "Desktop app", words: "tray background close window start sign in windows mac bandeja segundo plano cerrar ventana iniciar", only: "desktop" },
];

/** On the page, but only while something else is on or chosen: people find them under the setting they belong to. */
export const SHOWN_WITH_OTHERS = ["Sign in with Google", "Face ID, fingerprint or PIN", "Height", "Line width", "Road color", "Guide button", "Install updates automatically", "Blocked accounts", "Featured", "Show on maps", "Map style"];


/** The settings that fit every word typed, best first: in their name, then in their heading, then in other words for them. */
export function findSettings(query: string, t: (key: string) => string, here: ReadonlySet<SettingFor>): SettingEntry[] {
  const asked = wordsOf(query);
  if (!asked.length) return [];
  const whole = fold(query.trim());
  return SETTINGS_INDEX.filter((e) => !e.only || here.has(e.only))
    .map((entry, i) => {
      const name = wordsOf(`${t(entry.label)} ${entry.label}`);
      const heading = wordsOf(`${t(entry.section)} ${entry.section}`);
      const other = wordsOf(entry.words ?? "");
      let score = fold(t(entry.label)).startsWith(whole) ? 5 : 0;
      for (const word of asked) {
        const at = [name, heading, other].findIndex((list) => list.some((w) => w.startsWith(word)));
        if (at < 0) return null;
        score += [10, 4, 2][at]!;
      }
      return { entry, score, i };
    })
    .filter((f) => f !== null)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((f) => f.entry);
}
