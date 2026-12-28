/** Warnings that our server sends to a closed browser: the notifications (lib/push/tell.ts) and their settings. */
export const PUSH: Readonly<Record<string, string>> = {
  // ─── Notifications ─────────────────────────────────────────────────────────
  "{event} near one of your places": "{event} cerca de uno de tus lugares",
  "New weather alert near {place}": "Nueva alerta del tiempo cerca de {place}",
  "New weather alert near one of your places": "Nueva alerta del tiempo cerca de uno de tus lugares",
  "Open Storm Central to see whether it's for you.": "Abre Storm Central para ver si es para ti.",
  "less than a mile": "menos de una milla",
  "less than a kilometer": "menos de un kilómetro",
  "about {n} mile": "aproximadamente {n} milla",
  "about {n} miles": "aproximadamente {n} millas",
  "about {n} kilometer": "aproximadamente {n} kilómetro",
  "about {n} kilometers": "aproximadamente {n} kilómetros",
  "{event} near {place}": "{event} cerca de {place}",
  "{place} isn't in it. Its edge is {distance} away.": "{place} está fuera de la zona. El borde está a {distance}.",
  "This part of it is for a county or zone next door to {place}.": "Esta parte es para un condado o una zona vecina de {place}.",
  "Came late: {event} for {places}": "Llegó tarde: {event} para {places}",
  "It isn't on the National Weather Service's list right now. Open Storm Central to see what is on.": "Ahora mismo no está en la lista del Servicio Nacional de Meteorología. Abre Storm Central para ver qué está vigente.",
  "It was in effect until {time}. Open Storm Central to see what is on now.": "Estuvo vigente hasta las {time}. Abre Storm Central para ver qué está vigente ahora.",
  "Storms can change course, so keep an eye on the radar.": "Las tormentas pueden cambiar de rumbo: no pierdas de vista el radar.",
  "Storm Central: test": "Storm Central: prueba",
  "This is only a test. Warnings from our server can reach this device.": "Esto es solo una prueba. Los avisos de nuestro servidor pueden llegar a este dispositivo.",
  "Warnings are still on": "Los avisos siguen activados",
  "Nothing is happening. This is only a check that this device can be reached.": "No pasa nada. Solo comprobamos que este dispositivo recibe mensajes.",
  "Before this, the last contact was on {day}.": "Antes de esto, el último contacto fue el {day}.",
  "Warnings come for {places}. Is that still right? Open Alerts in the settings to change it.": "Los avisos son para {places}. ¿Sigue siendo correcto? Abre Alertas en la configuración para cambiarlo.",
  "Storms can change course: keep an eye on it, and be ready to take shelter.": "Las tormentas pueden cambiar de rumbo: no la pierdas de vista y prepárate para refugiarte.",

  // ─── The way there on an iPhone ────────────────────────────────────────────
  "An iPhone only allows this for sites on the Home Screen:": "El iPhone solo lo permite a los sitios de la pantalla de inicio:",
  "Tap ••• beside the address, then Share.": "Toca ••• junto a la dirección y luego Compartir.",
  "Tap the Share button at the edge of the screen.": "Toca el botón Compartir en el borde de la pantalla.",
  "Scroll down to Add to Home Screen. Leave Open as Web App on, and tap Add.": "Baja hasta Agregar a Inicio. Deja activado Abrir como app web y toca Agregar.",
  "Scroll down to Add to Home Screen, and tap Add.": "Baja hasta Agregar a Inicio y toca Agregar.",
  "Open Storm Central from your Home Screen, and press Warn me.": "Abre Storm Central desde la pantalla de inicio y toca Avísame.",
  "It starts out empty there: choose your place again, or sign in if your settings are synced.":
    "Allí empieza vacío: elige tu lugar otra vez, o inicia sesión si sincronizas tu configuración.",
  "You find this again in the settings, under Alerts.": "Esto también está en la configuración, en Alertas.",

  // ─── Settings ──────────────────────────────────────────────────────────────
  "Warnings while the app is closed": "Avisos con la app cerrada",
  "Warn me": "Avísame",
  "Our server watches the National Weather Service and sends new warnings to this device, usually a minute or two after they're issued. They can be late or never arrive, and none come while our server is down.":
    "Nuestro servidor vigila el Servicio Nacional de Meteorología y envía los avisos nuevos a este dispositivo, normalmente uno o dos minutos después de emitirse. Pueden llegar tarde o no llegar, y mientras nuestro servidor no funcione no llega ninguno.",
  "New warnings from the National Weather Service for {places}. They can be late or never arrive, so keep Wireless Emergency Alerts on.":
    "Avisos nuevos del Servicio Nacional de Meteorología para {places}. Pueden llegar tarde o no llegar nunca: deja activadas las Alertas Inalámbricas de Emergencia.",
  "Lock your phone now: a test comes in a few seconds. Alerts in the settings shows whether it works.":
    "Bloquea el teléfono ahora: en unos segundos llega una prueba. En la configuración, Alertas muestra si funciona.",
  "This couldn't be set up yet. Alerts in the settings says why.": "Todavía no se pudo activar. En la configuración, Alertas dice por qué.",
  "Our server only knows which squares of the map your places are in, each about 3.5 by 3 miles, not where exactly or who you are. It forgets them when you switch this off, or after 60 days without contact.":
    "Nuestro servidor solo sabe en qué cuadros del mapa están tus lugares, de unas 3.5 por 3 millas, no dónde exactamente ni quién eres. Los olvida cuando lo desactivas o tras 60 días sin contacto.",
  "Silent mode and Focus also silence these.": "El modo silencio y los modos de concentración también silencian estos avisos.",
  "This is not an official warning system, and no notification doesn't mean that you're safe. Keep Wireless Emergency Alerts on, and have a weather radio.":
    "Este no es un sistema oficial de avisos, y que no llegue ninguna notificación no significa que estés a salvo. Deja activadas las Alertas Inalámbricas de Emergencia y ten una radio meteorológica.",
  "On for {places}.": "Activado para {places}.",
  "For {places}.": "Para {places}.",
  "Not for {places}: our server only has U.S. warnings.": "No para {places}: nuestro servidor solo tiene avisos de EE. UU.",
  "Paused: no place in the U.S. is being watched.": "En pausa: no se vigila ningún lugar de EE. UU.",
  "Save a place first, below.": "Primero guarda un lugar, más abajo.",
  "Paused, because Notify me is off.": "En pausa, porque Notificarme está desactivado.",
  "Paused: no place is being watched.": "En pausa: no se vigila ningún lugar.",
  "Last contact with our server: {time}.": "Último contacto con nuestro servidor: {time}.",
  "The last test arrived {time}.": "La última prueba llegó {time}.",
  "A test comes in a few seconds. Lock your device now to see how it looks.": "En unos segundos llega una prueba. Bloquea el dispositivo ahora para ver cómo se ve.",
  "The test is on its way.": "La prueba está en camino.",
  "Switch off": "Desactivar",
  "Off. Our server is still being asked to forget this device.": "Desactivado. Seguimos pidiendo a nuestro servidor que olvide este dispositivo.",
  "Our server couldn't be reached. This is tried again while the app is open.": "No se pudo contactar con nuestro servidor. Se intenta de nuevo mientras la app está abierta.",
  "Our server has no room for more devices right now. This is tried again while the app is open.":
    "Nuestro servidor no tiene lugar para más dispositivos ahora. Se intenta de nuevo mientras la app está abierta.",
  "Our server isn't sending warnings right now.": "Nuestro servidor no envía avisos en este momento.",
  "Your browser couldn't set this up. Try again in a moment.": "Tu navegador no pudo activarlo. Inténtalo de nuevo en un momento.",
  "Your browser has ended this. Switch it on again.": "Tu navegador lo desactivó. Actívalo otra vez.",
  "Our server doesn't know this device any more. Close the app, open it again, and try once more.": "Nuestro servidor ya no conoce este dispositivo. Cierra la app, ábrela otra vez e inténtalo de nuevo.",
  "This needs iOS 16.4 or newer. You can update in the Settings app, under General.": "Hace falta iOS 16.4 o posterior. Puedes actualizar en la app Configuración, en General.",
  "On an iPhone this only works from Safari. Open this page there.": "En un iPhone esto solo funciona desde Safari. Abre esta página allí.",
  "On an iPad: open this page in Safari, tap Share, then Add to Home Screen. Open Storm Central from there, and press Warn me.":
    "En un iPad: abre esta página en Safari, toca Compartir y luego Agregar a Inicio. Abre Storm Central desde ahí y toca Avísame.",
  "Notifications are off for Storm Central. To turn them on: open the Settings app, then Notifications, then Storm Central, and switch on Allow Notifications. Then come back here.":
    "Las notificaciones de Storm Central están desactivadas. Para activarlas: abre la app Configuración, luego Notificaciones, luego Storm Central, y activa Permitir notificaciones. Después vuelve aquí.",
  "Our Android app checks for warnings by itself about every 15 minutes while it's closed, and for rain and lightning if you want. It doesn't depend on our server for warnings.":
    "Nuestra app para Android busca avisos por sí misma cada 15 minutos aproximadamente mientras está cerrada, y también lluvia y rayos si quieres. Para los avisos no depende de nuestro servidor.",
  "Get the Android app": "Descargar la app para Android",
  "Or without the app, in this browser. Use only one of the two, or every warning comes twice.": "O sin la app, en este navegador. Usa solo una de las dos opciones, o cada aviso llegará dos veces.",
  "If you have our Android app too, switch this off in one of them, or every warning comes twice.": "Si también tienes nuestra app para Android, desactívalo en una de las dos, o cada aviso llegará dos veces.",
  "Notifications are blocked for Storm Central. In Chrome: tap the sign beside the address, then Permissions, then Notifications. On your home screen: hold Storm Central's icon, then tap App info, then Notifications. Then come back here.":
    "Las notificaciones de Storm Central están bloqueadas. En Chrome: toca el símbolo junto a la dirección, luego Permisos y luego Notificaciones. En la pantalla de inicio: mantén presionado el ícono de Storm Central, luego Información de la app y luego Notificaciones. Después vuelve aquí.",
  "Notifications are blocked for this site. Allow them in your browser's settings for this site (the sign beside the address), then come back here.":
    "Las notificaciones de este sitio están bloqueadas. Permítelas en la configuración del navegador para este sitio (el símbolo junto a la dirección) y vuelve aquí.",
};
