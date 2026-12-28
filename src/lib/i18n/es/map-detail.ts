/** The detailed map: streets over the radar, sharp ground pictures, what's in a warning, signs and flood zones. */
export const MAP_DETAIL: Record<string, string> = {
  // radar-controls.tsx, map-style-controls.tsx, sign-picker.tsx
  "Streets and houses through the radar": "Calles y casas a través del radar",
  "See which streets are under the storm: thin lines over the radar when you zoom in.": "Ve qué calles están bajo la tormenta: líneas finas sobre el radar al acercar el mapa.",
  "Satellite map": "Mapa satelital",
  "Black and white": "Blanco y negro",
  "Flood zones (FEMA)": "Zonas inundables (FEMA)",
  "Where FEMA's map has a high flood risk, as stripes over the radar when you zoom in close. Not today's flood.":
    "Dónde el mapa de FEMA marca un riesgo alto de inundación, con rayas sobre el radar al acercarte mucho. No es la inundación de hoy.",
  "Not in the picture on air: too small for a video.": "No sale en la imagen al aire: es demasiado pequeño para un video.",
  "Signs on the map when zoomed in": "Símbolos en el mapa al acercarlo",
  "From public lists: some may have closed or be missing.": "De listas públicas: algunos pueden haber cerrado o faltar.",

  // lib/place-words.ts
  Hospital: "Hospital",
  Hospitals: "Hospitales",
  "Emergency hospital": "Hospital de emergencias",
  "Emergency room, no beds for staying.": "Sala de emergencias, sin camas para quedarse.",
  "Emergency hospitals": "Hospitales de emergencias",
  "Public airport": "Aeropuerto público",
  "Public airports": "Aeropuertos públicos",
  School: "Escuela",
  Schools: "Escuelas",
  "Nursing or assisted living home": "Hogar de ancianos o de vida asistida",
  "Nursing and assisted living homes": "Hogares de ancianos y de vida asistida",
  "Mobile home park": "Parque de casas móviles",
  "Mobile home parks": "Parques de casas móviles",

  // streets: scan-note.tsx
  "Scan {n} min ago.": "Escaneo de hace {n} min.",
  "Scan about {n} min ago.": "Escaneo de hace unos {n} min.",
  "Scan {h} h {m} min ago.": "Escaneo de hace {h} h {m} min.",
  "Scan less than a minute ago.": "Escaneo de hace menos de un minuto.",
  "Scan from {time}.": "Escaneo de {time}.",
  "Our estimate for {time}, not a scan.": "Estimación nuestra para {time}, no un escaneo.",
  "Model forecast for {time}, not a scan.": "Pronóstico del modelo para {time}, no un escaneo.",
  "Radar isn't exact to a street: a spot is about {distance} wide.": "El radar no distingue calles: un punto mide cerca de {distance}.",
  "It isn't exact to a street: a spot is about {distance} wide.": "No distingue calles: un punto mide cerca de {distance}.",
  "Radar isn't exact to a street: a spot can be {distance} wide or more.": "El radar no distingue calles: un punto puede medir {distance} o más.",

  // ground: ground-note.tsx
  "Exact to ~{distance}, not a street.": "Exacto a ~{distance}, no una calle.",
  "Ground pictures: {from} to {to}, not today": "Fotos del terreno: {from} a {to}, no de hoy",
  "Flash floods can happen anywhere. This is FEMA's map, not today's flood": "Puede haber inundaciones repentinas en cualquier lugar. Es el mapa de FEMA, no la inundación de hoy",
  "Ground pictures from {from} to {to}, not of today": "Fotos del terreno de {from} a {to}, no de hoy",

  // warnings and signs: in-this-warning.tsx, place-detail.tsx
  "Also where you tapped": "También donde tocaste",
  "In this warning": "En este aviso",
  "About {n} people lived here in the {year} Census": "Aquí vivían unas {n} personas según el censo de {year}",
  "Fewer than 100 people lived here in the {year} Census": "Aquí vivían menos de 100 personas según el censo de {year}",
  "About {n} people ({year} Census)": "Unas {n} personas (censo de {year})",
  "Fewer than 100 people ({year} Census)": "Menos de 100 personas (censo de {year})",
  "{n} mapped, not all": "{n} en el mapa, no todos",
  "not all on our lists": "no todos están en nuestras listas",
  "Public schools": "Escuelas públicas",
  "Assisted living homes aren't all on our lists here.": "Aquí no todos los hogares de vida asistida están en nuestras listas.",
  "Private schools aren't on our lists here.": "Aquí las escuelas privadas no están en nuestras listas.",
  "Mobile home parks are from {years}, some seen only on aerial pictures.": "Los parques de casas móviles son de {years}; algunos solo se vieron en fotos aéreas.",
  "Some on it were seen only on aerial pictures.": "Algunos solo se vieron en fotos aéreas.",
  "{n} mapped": "{n} en el mapa",
  "not on our lists": "no están en nuestras listas",
  "none mapped": "nada en el mapa",
  "From public lists, not a count of who is there now: some places may have closed or be missing.": "De listas públicas, no es un conteo de quién está ahí ahora: algunos lugares pueden haber cerrado o faltar.",
  "Not every emergency room is listed.": "No todas las salas de emergencia están en las listas.",
  "Many mobile homes are not in a park.": "Muchas casas móviles no están en un parque.",
  "{distance} {side} of your place": "a {distance} {side} de tu lugar",
  "Close place": "Cerrar lugar",
  "From a public list of {year}. It may have closed or moved since.": "De una lista pública de {year}. Puede haber cerrado o cambiado de lugar desde entonces.",

  "From Medicare's list of {year}. Call 911 in an emergency.": "De la lista de Medicare de {year}. En una emergencia, llama al 911.",

  // place-credits.tsx, lib/places/credits.ts
  People: "Personas",
  "Where people and places come from": "De dónde vienen las personas y los lugares",
  "Cleaned, merged with other lists and shortened to a name and a position.": "Depurada, combinada con otras listas y reducida a un nombre y una posición.",
  "Many private schools are missing: not all of them answer the survey, and nobody asks those in Puerto Rico.": "Faltan muchas escuelas privadas: no todas responden la encuesta, y a las de Puerto Rico nadie les pregunta.",
  "Assisted living homes: none in Michigan, Pennsylvania, Puerto Rico and Washington, D.C., and only the large ones in Georgia, Hawaii and Washington State. Mobile home parks: a list of 2013 to 2024, many seen only on aerial pictures, so some are gone; none in Puerto Rico, Hawaii and Washington, D.C.":
    "Hogares de vida asistida: ninguno en Míchigan, Pensilvania, Puerto Rico y Washington, D.C., y solo los grandes en Georgia, Hawái y el estado de Washington. Parques de casas móviles: una lista de 2013 a 2024, muchos vistos solo en fotos aéreas, así que algunos ya no existen; ninguno en Puerto Rico, Hawái y Washington, D.C.",
  "Only airports open to the public.": "Solo aeropuertos abiertos al público.",

  // flood: flood-key.tsx
  "High flood risk on FEMA's map, not today's flood": "Riesgo alto de inundación en el mapa de FEMA, no la inundación de hoy",
  "High risk on FEMA's map, not today's flood": "Alto riesgo en el mapa de FEMA, no la inundación de hoy",
  "Flash floods happen outside these zones too": "Las inundaciones repentinas también ocurren fuera de estas zonas",
  "Reduced risk behind a levee": "Riesgo reducido detrás de un dique",
  "Behind a levee": "Detrás de un dique",
  "FEMA has not worked out the risk here": "FEMA no ha determinado el riesgo aquí",
  "Risk not worked out": "Riesgo sin determinar",
  "FEMA has no digital map here": "FEMA no tiene mapa digital aquí",
  "No digital map": "Sin mapa digital",
  "No high-risk zone on FEMA's map in this view": "Ninguna zona de alto riesgo del mapa de FEMA en esta vista",
  "Zoom in to see FEMA's flood zones": "Acerca el mapa para ver las zonas inundables de FEMA",
  "Flood zones aren't shown in the distance": "Las zonas inundables no se muestran a lo lejos",
  "Loading satellite photos": "Cargando fotos satelitales",
  "Satellite photos didn't load. Trying again.": "Las fotos satelitales no se cargaron. Se reintentará.",
  "Loading flood zones": "Cargando zonas inundables",
  "Flood zones didn't load. Trying again.": "Las zonas inundables no se cargaron. Se reintentará.",
  "Some flood zones didn't load. Trying again.": "Algunas zonas inundables no se cargaron. Se reintentará.",
  "Flood zones": "Zonas inundables",

  // lib/flood-zones/clip-note.ts
  "Stripes: high flood risk on FEMA's map, not today's flood": "Rayas: riesgo alto de inundación en el mapa de FEMA, no la inundación de hoy",
  "Dashes: reduced risk behind a levee": "Guiones: riesgo reducido detrás de un dique",
  "Dots: FEMA has not worked out the risk": "Puntos: FEMA no ha calculado el riesgo",
  "Crosses: FEMA has no digital map": "Cruces: FEMA no tiene mapa digital",
  "Some flood zones didn't load.": "Algunas zonas inundables no se cargaron.",
};
