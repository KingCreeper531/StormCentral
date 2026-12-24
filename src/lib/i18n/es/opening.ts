/** What the page opens with (lib/opening.ts) and what warnings ask people to do (lib/warning-advice.ts). */
export const OPENING: Record<string, string> = {
  // ─── opening.ts: a warning ─────────────────────────────────────────────────
  // {when} and {time} come with their article: "las 8:00 p. m.", "el mié a las 12:00 p. m."
  "until {when}": "hasta {when}",
  // ─── lib/alert-meaning.ts ─────────────────────────────────────────────────
  "{what} is possible": "puede haber {what}",
  "{what} now or soon": "{what} ahora o pronto",
  "{what} is expected": "se espera {what}",
  "{what}, less serious than a warning": "{what}, menos grave que un aviso",
  "a tornado": "un tornado",
  "dangerous wind or waves on the water": "viento u oleaje peligroso en el agua",
  "a severe thunderstorm": "una tormenta eléctrica severa",
  "sudden flooding": "inundación repentina",
  "flooding from the sea": "inundación por el mar",
  "flooding along the shore": "inundación en la costa",
  flooding: "inundación",
  "very strong wind at sea": "viento muy fuerte en el mar",
  "a hurricane": "un huracán",
  "a tropical storm": "una tormenta tropical",
  "a sudden burst of heavy snow": "una nevada repentina e intensa",
  "heavy snow with strong wind": "una nevada intensa con viento fuerte",
  "thick ice": "una capa gruesa de hielo",
  "heavy snow or ice": "nieve intensa o hielo",
  "snow or ice": "nieve o hielo",
  "dangerous cold": "frío peligroso",
  frost: "una helada",
  "dangerous heat": "calor peligroso",
  "blowing dust": "polvo en el aire",
  "destructive wind": "viento destructivo",
  "strong wind": "viento fuerte",
  "fire that spreads fast": "fuego de rápida propagación",
  "an avalanche": "una avalancha",
  "a tsunami": "un tsunami",
  "dense fog": "niebla densa",
  "dense smoke": "humo denso",
  "dangerous surf": "oleaje peligroso",
  "until further notice": "hasta nuevo aviso",
  "from {start} until {when}": "desde {start} hasta {when}",
  "from {start} until further notice": "desde {start} hasta nuevo aviso",
  "from {start}": "desde {start}",
  "The warning ends at {time} unless it is extended.": "El aviso termina a {time}, a menos que se extienda.",
  "In effect until {when} unless it is extended.": "Vigente hasta {when}, a menos que se extienda.",
  "In effect from {start} until {when} unless it is extended.": "Vigente desde {start} hasta {when}, a menos que se extienda.",
  "In effect from {start} until further notice.": "Vigente desde {start} hasta nuevo aviso.",
  "In effect until further notice.": "Vigente hasta nuevo aviso.",
  "Issued {time}, {n} min left.": "Emitido {time}, quedan {n} min.",
  "Issued {time}, less than a minute left.": "Emitido {time}, queda menos de un minuto.",
  "Issued {time}.": "Emitido {time}.",
  "{place} is inside the warning area.": "{place} está dentro del área del aviso.",
  "Your area is inside the warning area.": "Tu zona está dentro del área del aviso.",
  "{place} is outside the warning area.": "{place} está fuera del área del aviso.",
  "Your area is outside the warning area.": "Tu zona está fuera del área del aviso.",
  "{place} is inside the area it covers.": "{place} está dentro del área que cubre.",
  "Your area is inside the area it covers.": "Tu zona está dentro del área que cubre.",
  "{place} is outside the area it covers.": "{place} está fuera del área que cubre.",
  "Your area is outside the area it covers.": "Tu zona está fuera del área que cubre.",
  "It covers the county or zone {place} is in.": "Cubre el condado o la zona donde está {place}.",
  "It covers the county or zone you are looking at.": "Cubre el condado o la zona que estás viendo.",
  "It covers the region {place} is in.": "Cubre la región donde está {place}.",
  "It covers the region you are looking at.": "Cubre la región que estás viendo.",
  "Tornado observed.": "Tornado observado.",
  "Radar indicated tornado.": "Tornado indicado por radar.",
  "A tornado is possible.": "Es posible un tornado.",
  "Hail to {size} and {wind} wind.": "Granizo de hasta {size} y viento de {wind}.",
  "Hail to {size}.": "Granizo de hasta {size}.",
  "Wind to {wind}.": "Viento de hasta {wind}.",
  "Destructive damage is possible.": "Puede haber daños destructivos.",
  "Considerable damage is possible.": "Puede haber daños considerables.",
  "Considerable flash flood damage is possible.": "Puede haber daños considerables por inundación repentina.",
  "{agency}: {text}": "{agency}: {text}",
  "Spotter network, not an official warning": "Red de observadores, no es un aviso oficial",
  "Steps without an agency's name are general safety advice, not part of the warning.":
    "Los pasos sin el nombre de una agencia son consejos generales de seguridad, no parte del aviso.",
  "This is general safety advice, not part of the warning.": "Estos son consejos generales de seguridad, no parte del aviso.",

  // ─── opening.ts: storms ────────────────────────────────────────────────────
  "Rotating storm about {time}": "Tormenta con rotación cerca de {time}",
  "Rain and hail about {time}": "Lluvia y granizo cerca de {time}",
  "Strong storm about {time}": "Tormenta fuerte cerca de {time}",
  // {side} is where it is, not where it goes: "al oeste" (say-time atSide).
  "In {n} min, {distance} {side} now. Our estimate from radar.": "En {n} min, ahora a {distance} {side}. Estimación nuestra según el radar.",
  "Arriving now. Our estimate from radar.": "Está llegando. Estimación nuestra según el radar.",
  "Rotating storm passes {distance} {side} about {time}": "Tormenta con rotación pasa a {distance} {side} cerca de {time}",
  "Closest in {n} min, {distance} {side} now. Our estimate from radar.":
    "Más cerca en {n} min, ahora a {distance} {side}. Estimación nuestra según el radar.",
  "Arrival in about {n} min. Our estimate from the storm's motion in the warning.": "Llegada en unos {n} min. Estimación nuestra según el movimiento de la tormenta que da el aviso.",
  "The storm arrives about {time}, by its motion in the warning.": "La tormenta llega cerca de {time}, según su movimiento en el aviso.",
  "The storm is arriving now, by its motion in the warning.": "La tormenta está llegando, según su movimiento en el aviso.",
  "Closest now. Our estimate from radar.": "Ahora está en su punto más cercano. Estimación nuestra según el radar.",
  "Follow official warnings.": "Sigue los avisos oficiales.",
  "Rotating storm": "Tormenta con rotación",
  "Heaviest rain and hail": "Lluvia más fuerte y granizo",
  "Heaviest rain": "Lluvia más fuerte",
  "{distance} {side} now.": "Ahora a {distance} {side}.",
  "Radar-detected rotation.": "Rotación detectada por el radar.",
  "Hail up to {size}.": "Granizo de hasta {size}.",
  "Rotation passes {side}": "La rotación pasa {side} de aquí",
  "{distance} {side} now, {closest} {closestSide} at its closest.": "Ahora a {distance} {side}, a {closest} {closestSide} en su punto más cercano.",
  "No arrival time right now. Storm tracking couldn't be updated.": "Sin hora de llegada por ahora. No se pudo actualizar el seguimiento de tormentas.",
  "No arrival time right now. The radar track is not clear enough.": "Sin hora de llegada por ahora. La trayectoria en el radar no es lo bastante clara.",

  // ─── components/opening: the slab, the rows and the storm list ─────────────
  "Official warning: {name}": "Aviso oficial: {name}",
  "What to do now": "Qué hacer ahora",
  "What to do": "Qué hacer",
  "Read the warning": "Leer el aviso",
  "Read it": "Leer",
  "{place} is inside it.": "{place} está dentro.",
  "Your area is inside it.": "Tu zona está dentro.",
  "Show fewer": "Mostrar menos",
  "Heavy rain here": "Lluvia fuerte aquí",
  "Heavy rain and hail here": "Lluvia fuerte y granizo aquí",
  "Rotating storm heading here": "Tormenta con rotación viene hacia aquí",
  "Rotating storm passes": "Tormenta con rotación pasa",
  "Rotating storm may pass": "Tormenta con rotación puede pasar",
  "Rotating storm passes by": "Tormenta con rotación pasa cerca",
  "Rotating storm may pass close by": "Tormenta con rotación puede pasar muy cerca",
  "It could make a tornado.": "Podría formar un tornado.",
  "About {time}.": "Hacia {time}.",
  min: "min",
  "{distance} {side}.": "A {distance} {side}.",
  "About {distance} {side}.": "A unas {distance} {side}.",
  "Storm tracking": "Seguimiento de tormentas",
  "Storm tracking, our estimate": "Seguimiento de tormentas, estimación nuestra",
  "Our estimate from radar": "Estimación nuestra según el radar",
  "Our estimate. Follow official warnings.": "Estimación nuestra. Sigue los avisos oficiales.",
  "Dashed on the map. Follow official warnings.": "Línea punteada en el mapa. Sigue los avisos oficiales.",
  "No arrival time right now. Storm tracking couldn't be loaded.": "Sin hora de llegada por ahora. No se pudo cargar el seguimiento de tormentas.",
  now: "ahora",
  "in {n} minute": "en {n} minuto",
  "in {n} minutes": "en {n} minutos",
  "Storm on its way": "Tormenta en camino",
  "Open weather.gov": "Abrir weather.gov",
  "The forecast below is still up to date.": "El pronóstico de abajo sigue al día.",
  // On the map and in narrow lists. {side} is "al oeste".
  "{distance} {side} of {place}": "a {distance} {side} de {place}",
  "{distance} {side}": "a {distance} {side}",
  "Rain, hail": "Lluvia, granizo",

  // ─── components/opening: the sheets ────────────────────────────────────────
  "Read the full warning": "Leer el aviso completo",
  "Back to what to do": "Volver a qué hacer",
  "Are you there? See what to do": "¿Estás ahí? Mira qué hacer",
  "In English:": "En inglés:",
  "In the words of {agency}": "En palabras de {agency}",
  "Also in effect here": "También vigente aquí",
  "This one has ended.": "Este ya terminó.",
  "This one is no longer listed for this place.": "Este ya no aparece en la lista para este lugar.",

  // ─── opening.ts: no warning, or no answer ──────────────────────────────────
  "{n} more": "{n} más",
  "{n} more warning here: {names}": "{n} aviso más aquí: {names}",
  "{n} more warnings here: {names}": "{n} avisos más aquí: {names}",
  "{n} more alert here: {names}": "{n} alerta más aquí: {names}",
  "{n} more alerts here: {names}": "{n} alertas más aquí: {names}",
  "Last checked {time}, {n} min ago.": "Última comprobación {time}, hace {n} min.",
  "Last checked {time}.": "Última comprobación {time}.",
  "{agency}, checked just now": "{agency}, comprobado hace un momento",
  "{agency}, checked {n} min ago": "{agency}, comprobado hace {n} min",
  "We can't check warnings right now": "No podemos comprobar los avisos en este momento",
  "From the Iowa State University archive, the weather service isn't answering": "Del archivo de la Universidad Estatal de Iowa; el servicio meteorológico no responde",
  "Warnings as of {time}, the weather service isn't answering": "Avisos actualizados {time}; el servicio meteorológico no responde",
  "There may be a warning we can't see. Use a weather radio, local TV or weather.gov.":
    "Puede haber un aviso que no vemos. Usa una radio meteorológica, la televisión local o weather.gov.",
  "There may be a newer warning we can't see.": "Puede haber un aviso más reciente que no vemos.",
  "Checking warnings": "Comprobando los avisos",
  "This takes a few seconds.": "Tarda unos segundos.",
  "Check your national weather service": "Consulta el servicio meteorológico de tu país",
  "The National Weather Service doesn't cover {place}, so we can't tell you there are no warnings.":
    "El Servicio Nacional de Meteorología no cubre {place}, así que no podemos decirte que no hay avisos.",
  "The National Weather Service doesn't cover this place, so we can't tell you there are no warnings.":
    "El Servicio Nacional de Meteorología no cubre este lugar, así que no podemos decirte que no hay avisos.",
  "Environment Canada lists no warnings for {place}": "Environment Canada no tiene avisos para {place}",
  "Environment Canada lists no warnings here": "Environment Canada no tiene avisos aquí",
  "Its own page is weather.gc.ca.": "Su propia página es weather.gc.ca.",
  "Check Environment Canada": "Consulta Environment Canada",
  "We can't tell you there are no warnings for {place}. They're at weather.gc.ca.": "No podemos decirte que no hay avisos para {place}. Están en weather.gc.ca.",
  "We can't tell you there are no warnings here. They're at weather.gc.ca.": "No podemos decirte que no hay avisos aquí. Están en weather.gc.ca.",
  "No warnings for {place}": "Sin avisos para {place}",
  "No warnings for your area": "Sin avisos para tu zona",
  "No warnings for {place} right now": "Sin avisos para {place} en este momento",
  "No warnings for your area right now": "Sin avisos para tu zona en este momento",
  "This is about today, not the time on the map. {checked}": "Esto es de hoy, no del momento que muestra el mapa. {checked}",

  // ─── warning-advice.ts: what to do now ─────────────────────────────────────
  "Take cover now": "Refúgiate ahora",
  "Move indoors now": "Entra a un edificio ahora",
  "Move to higher ground now": "Ve a un terreno más alto ahora",
  "Stay out of flood water": "Aléjate del agua de la inundación",
  "Stay off the roads now": "No salgas a la carretera ahora",
  "Move to safe harbor now": "Ve a un puerto seguro ahora",
  "Get away from the shore now": "Aléjate de la costa ahora",
  "Leave now if you are told to": "Sal ahora si te lo ordenan",
  "Follow local officials now": "Sigue ahora a las autoridades locales",
  "Be ready to act": "Prepárate para actuar",
  "Read the full text": "Lee el texto completo",

  // ─── warning-advice.ts: short instructions ─────────────────────────────────
  "Go to a basement or an inside room on the lowest floor of a sturdy building. Stay away from windows.":
    "Ve a un sótano o a un cuarto interior en el piso más bajo de un edificio sólido. Aléjate de las ventanas.",
  "Take shelter right away in the inside part of a well-built building. Stay away from windows.":
    "Refúgiate de inmediato en la parte interior de un edificio bien construido. Aléjate de las ventanas.",
  "Go inside a sturdy building and stay away from windows.": "Entra a un edificio sólido y aléjate de las ventanas.",
  "If you are where water can collect, move to high ground right away. Never walk or drive through flood water.":
    "Si estás donde puede acumularse el agua, ve de inmediato a un terreno alto. Nunca camines ni conduzcas por agua de inundación.",
  "Wait to drive until the squall has passed. No place on a highway is safe during a snow squall.":
    "Espera a que pase el chubasco de nieve antes de conducir. Ningún lugar de la carretera es seguro durante un chubasco de nieve.",
  "Don't drive into the dust. If it catches you, pull far off the pavement, stop, turn off your lights and take your foot off the brake.":
    "No conduzcas hacia el polvo. Si te alcanza, sal lo más posible del pavimento, detente, apaga las luces y quita el pie del freno.",
  "Protect yourself and your boat right away. Make for safe harbor, and make sure everyone on board wears a life jacket.":
    "Protégete y protege tu embarcación de inmediato. Dirígete a un puerto seguro y asegúrate de que todos a bordo lleven chaleco salvavidas.",
  "Stay out of the water and away from beaches and waterways. If officials tell you to leave, go quickly to high ground or inland.":
    "No entres al agua y aléjate de las playas y los canales. Si las autoridades te ordenan salir, ve rápido a un terreno alto o tierra adentro.",
  "Follow instructions from local officials, and leave right away if you are ordered to.":
    "Sigue las instrucciones de las autoridades locales y sal de inmediato si te lo ordenan.",
  "Check for evacuation orders from local officials, and leave right away if you are ordered to.":
    "Revisa si hay órdenes de evacuación de las autoridades locales y sal de inmediato si te lo ordenan.",
  "Read the full warning and follow instructions from local officials.": "Lee el aviso completo y sigue las instrucciones de las autoridades locales.",
  "Read the full text and follow instructions from local officials.": "Lee el texto completo y sigue las instrucciones de las autoridades locales.",
  "Stay informed and be ready to act if a warning is issued.": "Mantente informado y listo para actuar si se emite un aviso.",

  // A tornado warning and a flash flood warning at once.
  "Also in effect: {name}.": "También vigente: {name}.",
  "{name}, in the words of {agency}": "{name}, en palabras de {agency}",
  "Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.":
    "Refúgiate en un cuarto interior del piso más bajo que siga seco, no en un sótano que pueda inundarse.",
  "Lowest floor that stays dry, away from windows.": "Piso más bajo que siga seco, lejos de ventanas.",
  "Shelter on the lowest floor that stays dry.": "Refúgiate en el piso más bajo que siga seco.",
  "Go to the lowest floor that stays dry, and shelter in an inside room away from windows.":
    "Ve al piso más bajo que siga seco y refúgiate en un cuarto interior, lejos de las ventanas.",
  "Go to an inside room, away from windows. Large open rooms such as gyms are not safe.":
    "Ve a un cuarto interior, lejos de las ventanas. Los espacios grandes y abiertos, como los gimnasios, no son seguros.",
  "Go to an inside room without windows, on the lowest floor that stays dry. Stay out of a basement that can flood.":
    "Ve a un cuarto interior sin ventanas, en el piso más bajo que siga seco. No entres a un sótano que pueda inundarse.",
  "If water comes in": "Si entra agua",
  "Go up to a higher floor and stay away from windows. Don't climb into a closed attic: rising water can trap you there.":
    "Sube a un piso más alto y aléjate de las ventanas. No subas a un ático cerrado: el agua que sube puede atraparte allí.",
  "Go to the closest sturdy building that isn't in a low spot. Never walk or drive through flood water.":
    "Ve al edificio sólido más cercano que no esté en una zona baja. Nunca camines ni conduzcas por agua de inundación.",
  "Get down in your car and cover your head, but not where water is rising. Stay out of ditches and other low ground: they can flood.":
    "Agáchate dentro del auto y cúbrete la cabeza, pero no donde el agua esté subiendo. No te metas en zanjas ni otros terrenos bajos: pueden inundarse.",

  // ─── warning-advice.ts: "What to do" steps ─────────────────────────────────
  "In a building": "En un edificio",
  "In a mobile home, a vehicle or outdoors": "En una casa móvil, un vehículo o al aire libre",
  "In a mobile home or outdoors: go to the closest sturdy building.": "En una casa móvil o al aire libre: ve al edificio sólido más cercano.",
  "In a mobile home or outdoors: go to the closest sturdy building that isn't in a low spot.":
    "En una casa móvil o al aire libre: ve al edificio sólido más cercano que no esté en una zona baja.",
  "In a mobile home or outdoors": "En una casa móvil o al aire libre",
  "Only if you can't get to a shelter": "Solo si no puedes llegar a un refugio",
  "Stay away from windows": "Aléjate de las ventanas",
  "In a vehicle": "En un vehículo",
  "Where water can reach you": "Donde el agua puede alcanzarte",
  "On foot or driving": "A pie o conduciendo",
  Indoors: "En interiores",
  "If water traps you": "Si el agua te atrapa",
  "Before you drive": "Antes de conducir",
  "If you're already driving": "Si ya estás conduciendo",
  "If dust catches you driving": "Si el polvo te alcanza conduciendo",
  "If you can't pull off the road": "Si no puedes salir de la carretera",
  "On the water": "En el agua",
  "Near the shore": "Cerca de la costa",
  "Near the coast": "Cerca del mar",
  "If officials tell you to leave": "Si las autoridades te ordenan salir",
  Afterwards: "Después",
  "If you stay": "Si te quedas",
  "Wherever you are": "Dondequiera que estés",
  "Go to a basement, a safe room or an inside room on the lowest floor.": "Ve a un sótano, un cuarto seguro o un cuarto interior en el piso más bajo.",
  "Go to the closest sturdy shelter and protect yourself from flying debris. Mobile homes, sheds, tents and vehicles are not safe.":
    "Ve al refugio sólido más cercano y protégete de los escombros que vuelan. Las casas móviles, los cobertizos, las carpas y los vehículos no son seguros.",
  "Get down in your car and cover your head, or leave the car for low ground such as a ditch.":
    "Agáchate dentro del auto y cúbrete la cabeza, o deja el auto y ve a un terreno bajo, como una zanja.",
  "Large open rooms such as cafeterias, gyms and auditoriums are not safe either.": "Los espacios grandes y abiertos, como cafeterías, gimnasios y auditorios, tampoco son seguros.",
  "Take shelter in a small inside room, closet or hallway on the lowest level. Put as many walls as you can between you and the outside.":
    "Refúgiate en un cuarto interior pequeño, un armario o un pasillo en el nivel más bajo. Pon tantas paredes como puedas entre tú y el exterior.",
  "Keep away from skylights and glass doors too.": "Aléjate también de los tragaluces y las puertas de vidrio.",
  "Go to an inside room or a basement, away from windows. Large open rooms such as gyms are not safe.":
    "Ve a un cuarto interior o a un sótano, lejos de las ventanas. Los espacios grandes y abiertos, como los gimnasios, no son seguros.",
  "Go to a sturdy building right away. High winds can blow a mobile home over, sheds are not safe, and sheltering under a tree can be deadly.":
    "Ve de inmediato a un edificio sólido. Los vientos fuertes pueden volcar una casa móvil, los cobertizos no son seguros y refugiarse bajo un árbol puede ser mortal.",
  "Drive to a sturdy building if there is time. A vehicle is safer than being outdoors.":
    "Conduce hasta un edificio sólido si hay tiempo. Un vehículo es más seguro que estar al aire libre.",
  "Move to high ground right away. If officials tell you to leave, leave right away.":
    "Ve de inmediato a un terreno alto. Si las autoridades te ordenan salir, sal de inmediato.",
  "Never walk or drive through flood water, and never drive around barricades. About 12 inches of water can float a car.":
    "Nunca camines ni conduzcas por agua de inundación, y nunca rodees las barricadas. Unas 12 pulgadas (30 cm) de agua pueden hacer flotar un auto.",
  "Stay out of a basement or any room where water covers the outlets or cords are under water.":
    "No entres a un sótano ni a ningún cuarto donde el agua cubra los enchufes o haya cables bajo el agua.",
  "Go to the highest point you can and call 911 or your local emergency number.": "Ve al punto más alto que puedas y llama al 911 o al número de emergencias local.",
  "Wait until the squall has passed. No place on a highway is safe during a snow squall.":
    "Espera a que pase el chubasco. Ningún lugar de la carretera es seguro durante un chubasco de nieve.",
  "Slow down, turn on your headlights and hazard lights, and leave plenty of distance. Don't slam on the brakes.":
    "Reduce la velocidad, enciende los faros y las luces de emergencia y deja mucha distancia. No frenes de golpe.",
  "Don't enter the dust storm if you can avoid it.": "No entres en la tormenta de polvo si puedes evitarlo.",
  "Pull off the pavement as far as you can, stop, turn off your lights, set the parking brake and take your foot off the brake pedal. Never stop where traffic drives.":
    "Sal del pavimento lo más que puedas, detente, apaga las luces, pon el freno de mano y quita el pie del pedal del freno. Nunca te detengas donde circulan los autos.",
  "Drive at a speed that fits what you can see, with your lights on, and sound the horn now and then.":
    "Conduce a una velocidad acorde con lo que alcanzas a ver, con las luces encendidas, y toca la bocina de vez en cuando.",
  "Close all windows and turn off the air conditioning.": "Cierra todas las ventanas y apaga el aire acondicionado.",
  "Stay out of the water and away from beaches and waterways.": "No entres al agua y aléjate de las playas y los canales.",
  "Go quickly to a safe place outside the evacuation zone. If you have none, go as high or as far inland as you can.":
    "Ve rápido a un lugar seguro fuera de la zona de evacuación. Si no tienes uno, ve lo más alto o lo más tierra adentro que puedas.",
  "Stay out until officials say it is safe. The first wave may not be the last or the largest.":
    "No regreses hasta que las autoridades digan que es seguro. La primera ola puede no ser la última ni la más grande.",
  "Tornado, thunderstorm and flash flood warnings only": "Solo avisos de tornado, tormenta e inundación repentina",
  "Some county-wide alerts may be missing": "Pueden faltar algunas alertas para todo el condado",
  "Watches may be missing too.": "También pueden faltar vigilancias.",
  "Watches and county-wide alerts couldn't be loaded.": "No se pudieron cargar las vigilancias ni las alertas para todo el condado.",
  "Leave right away.": "Sal de inmediato.",
  "During the storm, take shelter in a small inside room, closet or hallway on the lowest level. Put as many walls as you can between you and the outside.":
    "Durante la tormenta, refúgiate en un cuarto interior pequeño, un armario o un pasillo en el nivel más bajo. Pon tantas paredes como puedas entre tú y el exterior.",
};
