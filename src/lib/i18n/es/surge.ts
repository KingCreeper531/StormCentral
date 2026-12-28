/** Storm surge: how high the sea may stand above the ground, in a warning, on the map and in the Layers menu (lib/surge). */
export const SURGE: Record<string, string> = {
  // lib/surge/words.ts
  "Up to 3 feet of water above ground is possible here.": "Aquí el agua puede subir hasta 3 pies sobre el suelo.",
  "Up to 3 to 6 feet of water above ground is possible here.": "Aquí el agua puede subir hasta 3 a 6 pies sobre el suelo.",
  "Up to 6 to 9 feet of water above ground is possible here.": "Aquí el agua puede subir hasta 6 a 9 pies sobre el suelo.",
  "More than 9 feet of water above ground is possible here.": "Aquí el agua puede subir más de 9 pies sobre el suelo.",
  "There is a 1 in 10 chance of higher water. Waves and rain floods come on top.": "Hay 1 posibilidad entre 10 de que el agua suba más. A eso se suman las olas y las inundaciones por lluvia.",
  "Your place is behind a levee. The forecast doesn't say how high the water may get there.": "Tu lugar está detrás de un dique. El pronóstico no dice cuánto puede subir el agua allí.",
  "Levees can break or be overtopped. Do what your local officials say.": "Un dique puede romperse o el agua puede pasar por encima. Haz lo que digan las autoridades locales.",
  "The forecast map shows no water from the sea right around your place.": "El mapa del pronóstico no muestra agua del mar justo alrededor de tu lugar.",
  "That doesn't mean it stays dry. The forecast can change, and less than 1 foot of water, rain floods and waves aren't on this map. Do what your local officials say.":
    "Eso no quiere decir que no se inunde. El pronóstico puede cambiar, y menos de 1 pie de agua, las inundaciones por lluvia y las olas no están en este mapa. Haz lo que digan las autoridades locales.",
  "Loading how high the water may get here…": "Cargando cuánto puede subir el agua aquí…",
  "How high the water may get here couldn't be loaded. Trying again.": "No se pudo cargar cuánto puede subir el agua aquí. Intentando de nuevo.",
  "The warning holds all the same.": "El aviso vale igual.",
  "The National Hurricane Center has no map yet of how high the water may get. Go by the warning.": "El Centro Nacional de Huracanes aún no tiene un mapa de cuánto puede subir el agua. Guíate por el aviso.",

  // surge-here.tsx
  "National Hurricane Center's forecast from {time}": "Pronóstico del Centro Nacional de Huracanes, publicado {time}",

  // surge-key.tsx
  "Up to 3 feet": "Hasta 3 pies",
  "3 to 6 feet": "3 a 6 pies",
  "6 to 9 feet": "6 a 9 pies",
  "More than 9 feet": "Más de 9 pies",
  "to 3 ft": "hasta 3 pies",
  "over 9 ft": "más de 9 pies",
  "Storm surge forecast": "Pronóstico de marejada ciclónica",
  "Storm surge above ground": "Marejada ciclónica sobre el suelo",
  "If a category {n} hits": "Si llega uno de categoría {n}",
  "If a category {n} hits, not now": "Si llega uno de categoría {n}, no ahora",
  "The storm surge forecast couldn't be loaded. Trying again.": "No se pudo cargar el pronóstico de marejada ciclónica. Intentando de nuevo.",
  "Part of the storm surge map didn't load. Trying again.": "Una parte del mapa de marejada ciclónica no se cargó. Intentando de nuevo.",
  "How high the sea may stand above the ground, forecast from {time}. There is a 1 in 10 chance of higher water.": "Cuánto puede subir el mar sobre el suelo, según el pronóstico publicado {time}. Hay 1 posibilidad entre 10 de que suba más.",
  "Not a forecast and not now: the highest the sea can get at each place in any hurricane of that strength.": "No es un pronóstico ni es ahora: lo más que puede subir el mar en cada lugar con cualquier huracán de esa fuerza.",
  "No color doesn't mean dry: less than 1 foot of water, rain floods and waves aren't on this map.": "Sin color no quiere decir seco: menos de 1 pie de agua, las inundaciones por lluvia y las olas no están en este mapa.",
  "No color doesn't mean dry": "Sin color no quiere decir seco",
  "Behind a levee: height not worked out": "Detrás de un dique: altura no calculada",
  "Zoom in to see it.": "Acércate para verlo.",

  // surge-field.tsx
  "Storm surge": "Marejada ciclónica",
  "Forecast, while a warning is open": "Pronóstico, mientras haya un aviso",
  "How high the sea may stand above the ground, from the National Hurricane Center, while a storm surge watch or warning is open.":
    "Cuánto puede subir el mar sobre el suelo, del Centro Nacional de Huracanes, mientras haya un aviso o una vigilancia de marejada ciclónica.",
  "The words in a storm surge warning stay.": "Lo que dice un aviso de marejada ciclónica se sigue viendo.",
  "Not a forecast and not now: the highest the sea can get at each place in any hurricane of that strength. While a storm surge watch or warning is open, the map shows the forecast instead.":
    "No es un pronóstico ni es ahora: lo más que puede subir el mar en cada lugar con cualquier huracán de esa fuerza. Mientras haya un aviso o una vigilancia de marejada ciclónica, el mapa muestra el pronóstico.",
};
