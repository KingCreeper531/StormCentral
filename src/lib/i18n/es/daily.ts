/** The Daily page panels (components/daily). */
export const DAILY: Record<string, string> = {
  // ─── Shared by several panels ──────────────────────────────────────────────
  High: "Máxima",
  Low: "Mínima",
  Humidity: "Humedad",
  "Next 24 hours": "Próximas 24 horas",
  "chance of precipitation": "de probabilidad de precipitación",

  // ─── stage.tsx, radar-bar.tsx ─────────────────────────────────────────────
  "The map couldn't be loaded. Check your connection.": "No se pudo cargar el mapa. Revisa tu conexión.",
  "The radar picture couldn't be loaded": "No se pudo cargar la imagen del radar",

  // ─── now.tsx ───────────────────────────────────────────────────────────────
  "Can't reach the forecast. Showing the one saved at {time}.": "No se puede obtener el pronóstico. Se muestra el guardado a las {time}.",
  "Offline. Showing the forecast saved at {time}.": "Sin conexión. Se muestra el pronóstico guardado a las {time}.",
  "Feels like {temp}": "Sensación térmica {temp}",
  "{sky}, feels like {temp}": "{sky}, sensación térmica {temp}",
  "{sky}, high {temp}": "{sky}, máxima {temp}",
  "{first}, low {temp}": "{first}, mínima {temp}",
  "High today {high}, tonight {low}": "Máxima hoy {high}, esta noche {low}",
  "High today {high}, low {low}": "Máxima hoy {high}, mínima {low}",
  "Low {temp}": "Mínima {temp}",
  "High {temp}": "Máxima {temp}",
  "Wind {speed} {dir}, gusts {gust}": "Viento {speed} {dir}, ráfagas {gust}",
  "Wind {speed} {dir}": "Viento {speed} {dir}",
  "Sunrise {time}": "Amanecer {time}",
  "Sunset {time}": "Atardecer {time}",
  "The rest of today": "El resto de hoy",
  "Rain in the next 3 hours": "Lluvia en las próximas 3 horas",

  // ─── rain-section.tsx, charts/rain-chart.tsx ───────────────────────────────
  "No precipitation expected in the next 3 hours": "No se espera precipitación en las próximas 3 horas",
  "{what} ending in about {n} min": "{what}, termina en unos {n} min",
  "{what} now, heavier in about {n} min, over in about {m} min": "{what} ahora, más fuerte en unos {n} min, termina en unos {m} min",
  "{what} now, lighter in about {n} min, over in about {m} min": "{what} ahora, más débil en unos {n} min, termina en unos {m} min",
  "{what} now, heavier in about {n} min": "{what} ahora, más fuerte en unos {n} min",
  "{what} now, lighter in about {n} min": "{what} ahora, más débil en unos {n} min",
  "{what} continuing for the next few hours": "{what} durante las próximas horas",
  "{what} starting in a few minutes": "{what} en pocos minutos",
  "{what} starting in about {n} min": "{what} en unos {n} min",
  "Inches every 15 min": "Pulgadas cada 15 min",
  "mm every 15 min": "mm cada 15 min",
  "Nothing measurable in these 3 hours": "Nada medible en estas 3 horas",
  "Precipitation over the next three hours": "Precipitación en las próximas tres horas",

  // ─── lib/weather/hour-marks.ts ({span} reads "de 3 a 5 p. m.", {time} "las 3 p. m.") ───
  "Warmest {span}": "Lo más cálido, {span}",
  "Warmest at {time}": "Lo más cálido, a {time}",

  // ─── opening/storm-tracking.tsx ────────────────────────────────────────────
  "in {n} min": "en {n} min",

  // ─── panels.tsx ────────────────────────────────────────────────────────────
  "10 days": "10 días",
  "More detail": "Más detalles",

  // ─── radar-bar.tsx, radar-stage.tsx ────────────────────────────────────────
  "NEXRAD national mosaic": "Mosaico nacional NEXRAD",
  "Open radar": "Abrir radar",
  "Radar preview": "Vista previa del radar",
  "Map credits": "Créditos del mapa",
  "{who}, {distance} away, just now": "{who}, a {distance}, hace un momento",
  "{who}, {distance} away, {n} min ago": "{who}, a {distance}, hace {n} min",
  "Not an official warning.": "No es un aviso oficial.",

  // ─── ten-days.tsx ──────────────────────────────────────────────────────────
  "A day's chance is for any time that day, so it can be higher than any single hour's.":
    "La probabilidad de un día cuenta cualquier momento de ese día, así que puede ser mayor que la de una sola hora.",

  // ─── conditions-panel.tsx, sun-moon-panel.tsx ──────────────────────────────
  "Conditions now": "Condiciones ahora",
  "Gusts {now} now, peak {peak} today": "Ráfagas {now} ahora, máx. {peak} hoy",
  "feels like {temp}": "sensación {temp}",
  "Rain still to come": "Lluvia por venir",
  "Rain or snow still to come": "Lluvia o nieve por venir",
  "{amount} all day": "{amount} en todo el día",
  "Sunrise in {n} min": "Amanece en {n} min",
  "Sunset in {n} min": "Atardece en {n} min",
  "sunrise {time}": "amanecer {time}",
  "sunset {time}": "atardecer {time}",
  "Wind from {dir}": "Viento del {dir}",
  "Wind direction unknown": "Dirección del viento desconocida",
  "Dew point {temp}": "Punto de rocío {temp}",
  "{delta} in 3 h": "{delta} en 3 h",
  "Max {n} today": "Máx. {n} hoy",
  "Cloud cover {pct}": "Nubosidad {pct}",
  "No data": "Sin datos",
  "Precipitation today": "Precipitación hoy",
  "Today so far": "Hoy hasta ahora",
  "{pct} chance": "{pct} de probabilidad",
  "{h} h {m} min of daylight": "{h} h {m} min de luz del día",
  Sunrise: "Amanecer",
  Sunset: "Atardecer",
  "{pct}% illuminated": "{pct}% iluminada",

  // ─── charts/hours-chart.tsx ────────────────────────────────────────────────
  "Earlier hours": "Horas anteriores",
  "Later hours": "Horas siguientes",

  // ─── fire-smoke-panel.tsx ("la amenaza": the levels are feminine) ──────────
  "Fire danger is {level}": "Amenaza de incendio {level}",
  "{level} on {day}": "{level} el {day}",
  "Through {day}": "Hasta el {day}",
  "Not above that through {day}": "No pasa de ahí hasta el {day}",
  "Humidity {pct}, gusts {wind}": "Humedad {pct}, ráfagas {wind}",
  "No active wildfires within {distance}.": "Sin incendios forestales activos a menos de {distance}.",
  "{n} active wildfire within {distance}.": "{n} incendio forestal activo a menos de {distance}.",
  "{n} active wildfires within {distance}.": "{n} incendios forestales activos a menos de {distance}.",
  "Fire weather from humidity and wind; smoke from PM2.5": "Tiempo de incendios según humedad y viento; humo según PM2.5",
  "Gusts {wind}": "Ráfagas {wind}",
  "{n} days since meaningful rain, so vegetation is drying out.":
    "{n} días sin lluvia significativa, así que la vegetación se está secando.",
  "Smoke and haze": "Humo y bruma",
  "Worsening: up to {n} µg/m³ around {day} {time}": "Empeorando: hasta {n} µg/m³ cerca del {day} a las {time}",
  "Active wildfires nearby": "Incendios forestales activos cercanos",
  "{acres} acre, {pct}% contained": "{acres} acre, {pct}% contenido",
  "{acres} acres, {pct}% contained": "{acres} acres, {pct}% contenido",
  "{acres} acre": "{acres} acre",
  "{acres} acres": "{acres} acres",
  "Size unknown, {pct}% contained": "Tamaño desconocido, {pct}% contenido",
  "Size unknown": "Tamaño desconocido",
  "and {n} more": "y {n} más",
  "Guidance only. Official fire danger comes from your local NWS office's Red Flag Warnings and fire agencies.":
    "Solo como orientación. El peligro de incendio oficial lo indican los avisos de bandera roja de tu oficina local del NWS y las agencias de bomberos.",

  // ─── rainfall-panel.tsx ────────────────────────────────────────────────────
  "No rain so far today": "Hoy no ha llovido",
  "{amount} of rain so far today": "{amount} de lluvia en lo que va de hoy",
  "{amount} so far today": "{amount} en lo que va de hoy",
  "{amount} still to come": "{amount} por venir",
  "Still to come": "Por venir",
  "all in inches": "todo en pulgadas",
  "all in mm": "todo en mm",
  "Estimated from weather models": "Estimado con modelos meteorológicos",
  "No flooding on the rivers nearby.": "Sin inundación en los ríos cercanos.",
  "River levels from NOAA gauges.": "Niveles de ríos de los medidores de NOAA.",
  Normal: "Normal",
  "Near flood stage": "Cerca del nivel de inundación",
  "Minor flooding": "Inundación menor",
  "Moderate flooding": "Inundación moderada",
  "Major flooding": "Inundación mayor",
  "Floods at {stage} {unit}": "Se inunda a {stage} {unit}",
  "{name} stage": "Nivel de {name}",
  "Forecast to reach {value} {unit} ({category})": "Se pronostica que llegue a {value} {unit} ({category})",
  "Forecast to rise to {value} {unit}": "Se pronostica que suba a {value} {unit}",
  "Forecast to fall to {value} {unit}": "Se pronostica que baje a {value} {unit}",
  "{date}: {amount} (forecast)": "{date}: {amount} (pronóstico)",
  "{date}: {amount}": "{date}: {amount}",
  "Rain totals are unavailable right now.": "Los totales de lluvia no están disponibles en este momento.",
  "Past 24 h": "Últimas 24 h",
  "Past 7 days": "Últimos 7 días",
  "Past hour": "Última hora",
  "Next 24 h": "Próximas 24 h",
  "Next 3 days": "Próximos 3 días",
  "No day with {amount} or more in the past month.": "Ningún día con {amount} o más en el último mes.",
  "Rain has fallen today.": "Hoy ha llovido.",
  "Last rain ({amount} or more) was yesterday.": "La última lluvia ({amount} o más) fue ayer.",
  "Last rain ({amount} or more) was {n} days ago.": "La última lluvia ({amount} o más) fue hace {n} días.",
  "Daily rainfall, past two weeks and next days": "Lluvia diaria, últimas dos semanas y próximos días",
  "Rivers and streams": "Ríos y arroyos",
  "{flooding} of {n} gauge flooding": "{flooding} de {n} medidor con inundación",
  "{flooding} of {n} gauges flooding": "{flooding} de {n} medidores con inundación",
  "{n} gauge, none flooding": "{n} medidor, sin inundación",
  "{n} gauges, none flooding": "{n} medidores, ninguno con inundación",

  // ─── climate-panel.tsx ─────────────────────────────────────────────────────
  "High {temp}, normal {normal} for {date}": "Máxima {temp}, normal {normal} para el {date}",
  "{month} rain": "Lluvia de {month}",
  "Normals and source": "Valores normales y fuente",
  "Normal rain in {month}: {toDate} by today, {total} for the month.": "Lluvia normal en {month}: {toDate} hasta hoy, {total} en el mes.",
  "Normal for the last 30 days: {amount}.": "Normal en los últimos 30 días: {amount}.",
  "Today is close to normal for the date": "Hoy está cerca de lo normal para la fecha",
  "Today is {d}° warmer than normal": "Hoy está {d}° más cálido de lo normal",
  "Today is {d}° warmer than normal, well out of the ordinary": "Hoy está {d}° más cálido de lo normal, algo muy fuera de lo común",
  "Today is {d}° cooler than normal": "Hoy está {d}° más fresco de lo normal",
  "Today is {d}° cooler than normal, well out of the ordinary": "Hoy está {d}° más fresco de lo normal, algo muy fuera de lo común",
  "Forecast highs compared with normal, next 7 days": "Máximas pronosticadas comparadas con lo normal, próximos 7 días",
  "Normals unavailable for today": "No hay valores normales para hoy",
  "Forecast high beats the record for the date": "La máxima pronosticada supera el récord para la fecha",
  "Forecast high is near the record": "La máxima pronosticada está cerca del récord",
  "Forecast low beats the record for the date": "La mínima pronosticada supera el récord para la fecha",
  "Forecast low is near the record": "La mínima pronosticada está cerca del récord",
  "Normal {value}": "Normal {value}",
  "Record high": "Máxima récord",
  "Record low": "Mínima récord",
  "{pct}% of normal": "{pct}% de lo normal",
  "Last 30 days": "Últimos 30 días",
  "Official {from}–{to} normals and records since {since} for {station}, from NOAA ACIS.":
    "Normales oficiales {from}–{to} y récords desde {since} para {station}, de NOAA ACIS.",
  "Official {from}–{to} normals and records since {since} for {station} ({distance} away), from NOAA ACIS.":
    "Normales oficiales {from}–{to} y récords desde {since} para {station} (a {distance}), de NOAA ACIS.",

  // ─── forecaster-notes-panel.tsx ────────────────────────────────────────────
  "The big picture": "El panorama general",
  "Latest thinking": "Análisis más reciente",
  "National Weather Service": "Servicio Nacional de Meteorología",
  Original: "Original",
  "Full discussion": "Discusión completa",
  "Jargon decoder, {n} term": "Glosario, {n} término",
  "Jargon decoder, {n} terms": "Glosario, {n} términos",

  // ─── forecast-source.tsx ───────────────────────────────────────────────────
  "updated just now, {source}": "actualizado hace un momento, {source}",
  "updated {n} min ago, {source}": "actualizado hace {n} min, {source}",
  "Your Google Weather API key": "Tu clave de la API Google Weather",
  "It stays on this device and goes straight to Google, so it uses your own free allowance (10,000 calls a month).":
    "Se queda en este dispositivo y va directo a Google, así que usa tu propia cuota gratuita (10,000 llamadas al mes).",
  "In {link}, enable the Weather API, then create a key under APIs & Services → Credentials.":
    "En {link}, activa la API Weather y luego crea una clave en APIs y servicios → Credenciales.",
  "Google Weather API key": "Clave de la API Google Weather",
  "Hide key": "Ocultar clave",
  "Show key": "Mostrar clave",
  "Forecast from": "Pronóstico de",
  "{label} ({region} only)": "{label} (solo {region})",
  Key: "Clave",

  // ─── severe-risk-panel.tsx ─────────────────────────────────────────────────
  "Show on map": "Ver en el mapa",
  "No severe risk": "Sin riesgo de tiempo severo",
  "SPC Day 1, valid until {time}.": "SPC día 1, válida hasta {time}.",
  "SPC Day 1.": "SPC día 1.",
  "SPC risk level": "Nivel de riesgo del SPC",
  Unavailable: "No disponible",
  "Chance of each hazard within {distance} of this location.": "Probabilidad de cada peligro a menos de {distance} de este lugar.",
  "Checking your key": "Comprobando tu clave",
  "Always full width at the top": "Siempre a todo el ancho arriba",
  "The temperature, rain, hours and radar open the page as one piece: moving one of them lays the page out in two columns, and Reset puts it back.":
    "La temperatura, la lluvia, las horas y el radar abren la página como una sola pieza: si mueves uno, la página pasa a dos columnas, y Restablecer la deja como estaba.",
  "Weather data by Open-Meteo.com": "Datos de Open-Meteo.com",
  "{openMeteo}, {licence}, with NOAA's National Blend; combined and adjusted by Storm Central.":
    "{openMeteo}, {licence}, con la Combinación Nacional de la NOAA; adaptados por Storm Central.",
  "{openMeteo}, {licence}, with ECMWF's IFS and AIFS and the German Weather Service's ICON; temperatures combined and adjusted by Storm Central.":
    "{openMeteo}, {licence}, con los modelos IFS y AIFS del ECMWF e ICON del Servicio Meteorológico Alemán; temperaturas combinadas y ajustadas por Storm Central.",
  "{openMeteo}, {licence}, with NOAA's National Blend; adjusted by Storm Central.":
    "{openMeteo}, {licence}, con la Combinación Nacional de la NOAA; ajustados por Storm Central.",
  "Google's forecast, with gaps filled from {name}, {licence}": "Pronóstico de Google, completado con datos de {name}, {licence}",
  "{openMeteo}, {licence}": "{openMeteo}, {licence}",
};
