/** The chance of rain or storms within the next hour (src/lib/next-hour, components/radar/next-hour.tsx). */
export const NEXT_HOUR: Record<string, string> = {
  "Chance of rain in the next hour (Experiment)": "Probabilidad de lluvia en la próxima hora (experimento)",
  "A computer that learned from four years of radar says how likely rain or storms are within the hour, place by place. {limits} While it's on, weak storm cells and reports of rain and snow step back from the map.":
    "Una computadora que aprendió de cuatro años de radar dice qué tan probable es que llueva o haya tormentas en la próxima hora, lugar por lugar. {limits} Mientras está activo, las celdas de tormenta débiles y los reportes de lluvia y nieve se retiran del mapa.",
  "It rarely sees new storms coming. This is not a warning.": "Casi nunca ve venir tormentas nuevas. Esto no es un aviso.",
  "It doesn't reach {place}.": "No llega hasta {place}.",
  "The chance for the next hour is out of date. Waiting for a new one.": "La probabilidad para la próxima hora ya es vieja. Esperando una nueva.",
  "The chance for the next hour can't be loaded.": "No se puede cargar la probabilidad para la próxima hora.",
  rain: "lluvia",
  "rain, more than drizzle,": "lluvia, más que llovizna,",
  "rain or snow, more than drizzle or flurries,": "lluvia o nieve, más que llovizna o nieve muy ligera,",
  "rain or snow": "lluvia o nieve",
  "a heavy shower or storm": "aguacero o tormenta",
  "heavy rain or snow": "lluvia fuerte o nevada",
  "Not enough radar around {place}, so it can't tell.": "No hay suficiente radar alrededor de {place}, así que no puede decirlo.",
  "{place}: {what} there already at {scan}.": "{place}: {what} ya a {scan}.",
  "{place}: {what} by {time}, less than 1 in 10.": "{place}: {what} antes de {time}, menos de 1 de cada 10.",
  "{place}: {what} by {time}, about {n} in 10.": "{place}: {what} antes de {time}, unas {n} de cada 10.",
  "{place}: maybe {what} by {time}, about {n} in 10.": "{place}: quizás {what} antes de {time}, unas {n} de cada 10.",
  "{place}: {what} likely by {time}, about {n} in 10.": "{place}: {what} probable antes de {time}, unas {n} de cada 10.",
  "{place}: {what} very likely by {time}, about {n} in 10.": "{place}: {what} muy probable antes de {time}, unas {n} de cada 10.",
  "{place}: {what} very likely by {time}, more than 9 in 10.": "{place}: {what} muy probable antes de {time}, más de 9 de cada 10.",
  "Radar from {time}.": "Radar de {time}.",
  "Not shown while a warning is in effect for this place. Follow the warning.": "No se muestra mientras haya un aviso para este lugar. Sigue el aviso.",
  "Rain on the radar": "Lluvia en el radar",
  "Rain or snow likely": "Lluvia o nieve probable",
  "Rain or snow very likely": "Lluvia o nieve muy probable",
  "Heavy rain or snow likely": "Lluvia fuerte o nevada probable",
  "Heavy rain or snow very likely": "Lluvia fuerte o nevada muy probable",
  "Chance of rain or snow on the radar by {time}": "Probabilidad de lluvia o nieve en el radar antes de {time}",
  "Likely on most of this map.": "Probable en la mayor parte de este mapa.",
  "Less likely": "Menos probable",
  "Likely on most of the rest of this map.": "Probable en la mayor parte del resto de este mapa.",
  "Gray: less likely": "Gris: menos probable",
  "Gray: less likely, under 5 in 10": "Gris: menos probable, menos de 5 de cada 10",
  "Chance of": "Probabilidad de",
  "Heavy showers and storms": "Aguaceros y tormentas",
  Maybe: "Quizás",
  Likely: "Probable",
  "Very likely": "Muy probable",
  "Inside the dots: likely, 5 to 7 in 10": "Dentro de los puntos: probable, 5 a 7 de cada 10",
  "Inside the dashes: very likely, 8 to 10 in 10": "Dentro de las rayas: muy probable, 8 a 10 de cada 10",
  "Inside: likely": "Adentro: probable",
  "Outside the lines it can still come.": "Fuera de las líneas también puede llegar.",
  "A small one, maybe": "Una pequeña, quizás",
  "Circle: maybe a small one, 3 to 4 in 10 inside": "Círculo: quizás una pequeña, 3 a 4 de cada 10 adentro",
  "It can still come there.": "Allí también puede llegar.",
  "Hatched: not enough radar, so it can't tell.": "Rayado: no hay suficiente radar, así que no puede decirlo.",
  "Its lines show from the newest radar picture on.": "Sus líneas se ven a partir de la imagen de radar más reciente.",
  "Zoom in for the lines around likely storms.": "Acércate para ver las líneas alrededor de las tormentas probables.",
  "Rain likely": "Lluvia probable",
  "Rain very likely": "Lluvia muy probable",
  "Storms likely": "Tormentas probables",
  "Storms very likely": "Tormentas muy probables",
  "Chance of rain on the radar by {time}": "Probabilidad de lluvia en el radar antes de {time}",
  "Chance of a heavy shower or storm by {time}": "Probabilidad de aguacero o tormenta antes de {time}",
  Experiment: "Experimento",
  "How often is it right?": "¿Qué tan seguido acierta?",
  "Tested on 35 days of 2026 with every radar picture, 2 minutes apart, at places where it wasn't raining yet.":
    "Probado en 35 días de 2026 con cada imagen de radar, cada 2 minutos, en lugares donde aún no llovía.",
  "Where it said maybe, rain came 3 or 4 times in 10. Likely: 6 in 10. Very likely: 9 in 10.":
    "Donde dijo quizás, llovió 3 o 4 de cada 10 veces. Probable: 6 de cada 10. Muy probable: 9 de cada 10.",
  "Of 100 places where rain came, 61 to 66 lay inside a line as the map draws it, and 44 on a map of several states.":
    "De 100 lugares donde llovió, de 61 a 66 estaban dentro de una línea tal como la dibuja el mapa, y 44 en un mapa de varios estados.",
  "With as many false alarms it found 68 of 100 places where rain came. Future radar, which only moves the storms along, found 52.":
    "Con las mismas falsas alarmas encontró 68 de cada 100 lugares donde llovió. El radar futuro, que solo mueve las tormentas, encontró 52.",
  "Drizzle and light snow are often too weak for it.":
    "La llovizna y la nieve ligera suelen ser demasiado débiles para verlas.",
  "Tested on 35 days of 2026 with every radar picture, 2 minutes apart, at places without a heavy shower or storm yet.":
    "Probado en 35 días de 2026 con cada imagen de radar, cada 2 minutos, en lugares donde aún no había aguacero ni tormenta.",
  "Where it said maybe, one came 3 or 4 times in 10. Likely: 6 in 10. Very likely: nearly 9 in 10.":
    "Donde dijo quizás, llegó 3 o 4 de cada 10 veces. Probable: 6 de cada 10. Muy probable: casi 9 de cada 10.",
  "Of 100 places where one came, only about 40 lay inside a line or circle as the map draws it. Of 100 with a strong storm, about 62.":
    "De 100 lugares donde llegó, solo unos 40 estaban dentro de una línea o un círculo tal como los dibuja el mapa. De 100 con una tormenta fuerte, unos 62.",
  "Inside the dots one came about 6 times in 10, inside the circles 3 to 4 times, inside the dashes nearly 9 times.":
    "Dentro de los puntos llegó una unas 6 de cada 10 veces, dentro de los círculos de 3 a 4, dentro de las rayas casi 9.",
  "Of new storms far from any other it saw about 1 in 8 an hour ahead.":
    "De las tormentas nuevas lejos de cualquier otra vio 1 de cada 8 una hora antes.",
  "With as many false alarms it found 55 of 100 places where one came. Future radar, which only moves the storms along, found 36.":
    "Con las mismas falsas alarmas encontró 55 de cada 100 lugares donde llegó. El radar futuro, que solo mueve las tormentas, encontró 36.",
  "Around rotating storms it gives more false alarms than Future radar: 41 of 100 against 35.":
    "Alrededor de tormentas con rotación da más falsas alarmas que el radar futuro: 41 de cada 100 frente a 35.",
};
