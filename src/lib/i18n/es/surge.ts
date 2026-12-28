/** Storm surge: how high the sea may stand above the ground, in a warning, on the map and in the Layers menu (lib/surge). */
export const SURGE: Record<string, string> = {
  // lib/surge/words.ts
  "{n} feet": "{n} pies",
  "{n} feet ({m} m)": "{n} pies ({m} m)",
  "Up to {height} of water above ground is possible here.": "Aquí el agua puede subir hasta {height} sobre el suelo.",
  "More than {height} of water above ground is possible here.": "Aquí el agua puede subir más de {height} sobre el suelo.",
  "There is a 1 in 10 chance of higher water. Waves and rain floods come on top.": "Hay 1 posibilidad entre 10 de que el agua suba más. A eso se suman las olas y las inundaciones por lluvia.",
  "This may be another storm's map: the water can get much higher. Go by the warning.": "Este puede ser el mapa de otra tormenta: el agua puede subir mucho más. Guíate por el aviso.",
  "Your place is behind or beside a levee. The forecast doesn't say how high the water may get there.": "Tu lugar está detrás o al lado de un dique. El pronóstico no dice cuánto puede subir el agua allí.",
  "Levees can break or be overtopped. Do what your local officials say.": "Un dique puede romperse o el agua puede pasar por encima. Haz lo que digan las autoridades locales.",
  "The forecast map shows no water from the sea right around your place.": "El mapa del pronóstico no muestra agua del mar justo alrededor de tu lugar.",
  "There is up to a 1 in 10 chance that it gets here all the same. Less than 1 foot of water, rain floods and waves aren't on this map. Go by the warning and what your local officials say.":
    "Aun así, hay hasta 1 posibilidad entre 10 de que llegue aquí. Menos de 1 pie de agua, las inundaciones por lluvia y las olas no están en este mapa. Guíate por el aviso y por lo que digan las autoridades locales.",
  "The forecast map can't tell for your place.": "El mapa del pronóstico no permite saberlo para tu lugar.",
  "Go by the warning and what your local officials say.": "Guíate por el aviso y por lo que digan las autoridades locales.",
  "Loading how high the water may get here…": "Cargando cuánto puede subir el agua aquí…",
  "How high the water may get here couldn't be loaded. Trying again.": "No se pudo cargar cuánto puede subir el agua aquí. Intentando de nuevo.",
  "The warning holds all the same.": "El aviso vale igual.",
  "The National Hurricane Center has no map yet of how high the water may get here. Go by the warning.": "El Centro Nacional de Huracanes aún no tiene un mapa de cuánto puede subir el agua aquí. Guíate por el aviso.",

  // surge-here.tsx
  "National Hurricane Center's forecast from {time}": "Pronóstico del Centro Nacional de Huracanes, publicado {time}",

  // surge-key.tsx
  "Up to 3 feet": "Hasta 3 pies",
  "3 to 6 feet": "3 a 6 pies",
  "6 to 9 feet": "6 a 9 pies",
  "More than 9 feet": "Más de 9 pies",
  "to {a} m": "hasta {a} m",
  "{a}–{b} m": "{a}–{b} m",
  "over {a} m": "más de {a} m",
  "No map yet for {place}. Go by the warning.": "Aún no hay mapa para {place}. Guíate por el aviso.",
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
  "Zoom in: from far out, parts of this map may be missing.": "Acércate: desde lejos pueden faltar partes de este mapa.",
  "This map isn't about the coastal flooding you are warned of now. Your alert says what is expected.": "Este mapa no trata de la inundación costera de la que se te avisa ahora. Tu alerta dice lo que se espera.",

  // surge-field.tsx
  "Storm surge": "Marejada ciclónica",
  "Forecast, while a surge warning is open": "Pronóstico, mientras haya un aviso de marejada",
  "How high the sea may stand above the ground, from the National Hurricane Center, while a storm surge watch or warning is open. There is no such map for a coastal flood warning.":
    "Cuánto puede subir el mar sobre el suelo, del Centro Nacional de Huracanes, mientras haya un aviso o una vigilancia de marejada ciclónica. Para un aviso de inundación costera no hay un mapa así.",
  "The words in a storm surge warning stay.": "Lo que dice un aviso de marejada ciclónica se sigue viendo.",
  "Not a forecast and not now: the highest the sea can get at each place in any hurricane of that strength. While a storm surge watch or warning is open, the map shows the forecast instead.":
    "No es un pronóstico ni es ahora: lo más que puede subir el mar en cada lugar con cualquier huracán de esa fuerza. Mientras haya un aviso o una vigilancia de marejada ciclónica, el mapa muestra el pronóstico.",
};
