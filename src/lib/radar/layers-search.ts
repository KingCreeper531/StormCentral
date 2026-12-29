import { wordsOf } from "@/lib/fold";

/**
 * Every row of Radar's Layers tab, for the search above it: what it's called there, the group it stands in, and what
 * else people call it. A test holds this list against the rows themselves (layers-search.test.ts).
 */

/** Who has a row that isn't there for everyone. */
export type LayerFor = "community" | "next-hour" | "live" | "archive";

export interface LayerEntry {
  /** The group's heading where the groups stand open (radar-controls.tsx, layers-tab.tsx), as a key for `t`. */
  group: string;
  /** The row's own words, as a key for `t`. */
  label: string;
  /** Other words for it, English and Spanish. */
  words?: string;
  only?: LayerFor;
}

const RADAR = { group: "Radar" } as const;
const SHOW = { group: "Display" } as const;
const OVER = { group: "Overlays" } as const;
const MAP = { group: "Map style" } as const;
const PAST = { group: "Radar archive", only: "archive" } as const;

export const LAYERS_INDEX: readonly LayerEntry[] = [
  { ...RADAR, label: "Source", words: "national mosaic single site station doppler nexrad tower nearest mosaico nacional estación único cercano" },
  { ...RADAR, label: "Product", words: "reflectivity velocity doppler storm-relative srv ref vel wind speed rain rainfall hail base professional products tilt elevation reflectividad velocidad viento lluvia granizo producto inclinación" },

  { ...SHOW, label: "Frames", words: "loop animation images number memory bucle animación imágenes cuadros" },
  { ...SHOW, label: "Opacity", words: "transparent transparency see through fade strength transparente opacidad transparencia" },
  { ...SHOW, label: "Loop history", words: "hours past animation longer 2 4 horas pasado bucle animación" },
  { ...SHOW, label: "Smoothed radar", words: "smooth blur pixels blocky sharp suave píxeles nítido" },
  { ...SHOW, label: "Color-blind safe colors", words: "colorblind daltonism deuteranopia palette accessibility daltónico daltonismo paleta" },
  { ...SHOW, label: "Smooth cross-fade", words: "blend animation loop fade transición animación bucle" },
  { ...SHOW, label: "Other countries' radar", words: "canada germany finland netherlands japan world international canadá alemania finlandia países bajos japón mundo internacional" },
  { ...SHOW, label: "Future radar (next hour)", words: "forecast nowcast minutes ahead prediction rain rainfall futuro pronóstico predicción minutos lluvia" },
  { ...SHOW, label: "Chance of rain in the next hour (Experiment)", words: "ai probability percent future forecast storms ia probabilidad lluvia tormentas pronóstico", only: "next-hour" },
  { ...SHOW, label: "Future radar (next 6 hours)", words: "hrrr model forecast ahead prediction rain rainfall modelo futuro pronóstico predicción lluvia" },
  { ...SHOW, label: "GOES satellite", words: "clouds infrared visible imagery nubes infrarrojo imágenes satélite" },
  { ...SHOW, label: "Satellite map (no clouds)", words: "photo aerial ground earth picture imagery foto aérea tierra suelo imágenes satélite" },
  { ...SHOW, label: "Snow", words: "snowfall depth winter blizzard forecast inches nieve nevada profundidad invierno pronóstico" },

  { group: "Your layers", label: "Your layers", words: "placefile kml geojson import add own custom file link gis importar agregar propias archivo enlace capa" },

  { ...OVER, label: "NWS warnings", words: "polygons watches advisories tornado severe flood alerts polígonos vigilancias avisos alertas inundación" },
  { ...OVER, label: "Warnings of other countries", words: "abroad europe world extranjero europa mundo avisos" },
  { ...OVER, label: "Spotter network warnings (unofficial)", words: "warngen community polygons comunidad observadores avisos", only: "community" },
  { ...OVER, label: "Projected storm tracks", words: "path direction arrival cone moving trayectoria dirección camino" },
  { ...OVER, label: "Lightning (last 15 min)", words: "strikes bolts thunder lightening glm rayos relámpagos truenos" },
  { ...OVER, label: "Radar-detected rotation (TVS)", words: "tornado vortex signature mesocyclone spin rotación vórtice mesociclón" },
  { ...OVER, label: "Radar storm cells", words: "hail vil tops cell table scit granizo celdas tormentas" },
  { ...OVER, label: "NWS storm reports", words: "lsr damage hail wind tornado local reports daños granizo viento reportes informes" },
  { ...OVER, label: "Hurricanes and tropical storms", words: "cone nhc cyclone depression tropics huracán huracanes cono ciclón trópico" },
  { ...OVER, label: "SPC Day 1 outlook", words: "severe risk slight enhanced moderate high marginal tornado hail wind convective riesgo severo pronóstico granizo viento" },
  { ...OVER, label: "Automatic storm outlook (Experiment)", words: "mesoscale discussion mcd computer severe areas ai discusión automático ia", only: "live" },
  { ...OVER, label: "Spotter reports (6 h)", words: "community posts photos comunidad observadores fotos reportes", only: "community" },
  { ...OVER, label: "Storm chasers (live)", words: "streams positions cars cazatormentas transmisión posición", only: "community" },
  { ...OVER, label: "Live cameras", words: "cams webcams traffic wildfire fire river volcano roads cámaras tráfico incendio río volcán" },
  { ...OVER, label: "Buoys", words: "sea ocean waves water temperature marine coast boya mar océano olas costa" },
  { ...OVER, label: "Wave forecast (48 h)", words: "sea ocean surf swell height marine olas oleaje mar océano altura" },
  { ...OVER, label: "Aviation weather", words: "metar airports flight sigmet airmet ifr vfr pilots taf aeropuertos vuelo pilotos aviación" },
  { ...OVER, label: "Signs on the map when zoomed in", words: "hospitals schools shelters fire stations police signs hospitales escuelas refugios bomberos policía" },
  { ...OVER, label: "Flood zones (FEMA)", words: "floodplain high risk 100-year inundación inundables riesgo" },
  { ...OVER, label: "Storm surge", words: "hurricane coast flooding water category marejada huracán costa inundación categoría" },
  { ...OVER, label: "Radar sites", words: "stations nexrad towers rings estaciones torres" },
  { ...OVER, label: "Range rings", words: "distance circles miles bearing lines distancia círculos millas anillos" },

  { group: "Model maps", label: "Forecast map", words: "model temperature wind speed gusts cape snowfall rain rainfall precipitation open-meteo particles gfs modelo temperatura viento ráfagas nieve lluvia partículas" },

  { ...MAP, label: "Basemap", words: "dark light mode streets map background theme modo oscuro claro calles mapa fondo" },
  { ...MAP, label: "Living map", words: "snow night city lights rivers flood nieve noche luces ríos", only: "live" },
  { ...MAP, label: "Terrain shading", words: "hillshade hills mountains relief elevation topography 3d terreno topografía cerros montañas relieve elevación" },
  { ...MAP, label: "3D terrain", words: "3d tilt mountains hills height elevation topography terreno topografía inclinar montañas cerros altura elevación" },
  { ...MAP, label: "3D buildings", words: "3d tilt houses towers skyscrapers city height windows night inclinar edificios casas torres rascacielos ciudad altura ventanas noche" },
  { ...MAP, label: "Shadows", words: "sun sunlight light shade buildings 3d sol luz sombra edificios" },
  { ...MAP, label: "Buttons to move the map", words: "arrows pan drag tremor finger flechas arrastrar temblor dedo mover", only: "live" },
  { ...MAP, label: "Countries", words: "borders lines country color width fronteras líneas país" },
  { ...MAP, label: "States and provinces", words: "state borders lines color width fronteras líneas estado" },
  { ...MAP, label: "Counties", words: "county borders lines color width fronteras líneas condado" },
  { ...MAP, label: "Roads", words: "highways streets interstate color carreteras calles autopistas" },
  { ...MAP, label: "Streets and houses through the radar", words: "roads buildings neighborhood carreteras edificios barrio" },
  { ...MAP, label: "Cities and places", words: "city town names labels ciudad pueblo nombres etiquetas" },
  { ...MAP, label: "Road names", words: "highway numbers street labels carretera calle nombres etiquetas" },
  { ...MAP, label: "Rivers, lakes and seas", words: "water names labels agua nombres etiquetas" },
  { ...MAP, label: "Airports, parks and peaks", words: "names labels nombres etiquetas" },
  { ...MAP, label: "Label size", words: "text font bigger larger smaller letters names texto grande pequeño letras nombres", only: "live" },
  { ...MAP, label: "Water color", words: "lakes rivers ocean blue agua lagos ríos azul" },
  { ...MAP, label: "Land color", words: "ground background tierra fondo" },
  { ...MAP, label: "Parks, woods and land use", words: "green forest trees verde bosque árboles" },
  { ...MAP, label: "Buildings", words: "houses casas edificios" },

  { ...PAST, label: "Radar archive", words: "past old history date replay storm katrina joplin moore pasado historia fecha antiguo tormenta" },
  { ...PAST, label: "Past tornadoes", words: "history tracks paths since 2008 historia trayectorias pasado" },
];

/** What people add to a word without meaning another: "tornados" for a tornado, "inundaciones". */
const ENDING = /^(?:e?s|ing|ed)$/;
const fits = (listed: string, typed: string) => listed.startsWith(typed) || (listed.length > 3 && typed.startsWith(listed) && ENDING.test(typed.slice(listed.length)));

/**
 * The rows that fit every word typed, in the order they stand in. When some fit by their name or group, the ones that
 * only fit by other words for them stay too: there are few, and the row itself says what it is.
 */
export function findLayers(query: string, t: (key: string) => string, here: ReadonlySet<LayerFor>): LayerEntry[] {
  const asked = wordsOf(query);
  if (!asked.length) return [];
  return LAYERS_INDEX.filter((e) => {
    if (e.only && !here.has(e.only)) return false;
    const has = wordsOf([t(e.label), e.label, t(e.group), e.group, e.words ?? ""].join(" "));
    return asked.every((word) => has.some((w) => fits(w, word)));
  });
}
