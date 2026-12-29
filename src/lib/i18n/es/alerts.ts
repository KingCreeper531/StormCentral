/** Alerts settings (components/alerts/**): notifications, more notifications, saved places, custom alerts. */
export const ALERTS: Record<string, string> = {
  // ─── Notifications panel ───────────────────────────────────────────────────
  Notifications: "Notificaciones",
  "Notifications go by the U.S. National Weather Service. For places outside the U.S. and its territories none come: no notification doesn't mean no warning there.":
    "Las notificaciones siguen al Servicio Nacional de Meteorología de EE. UU. Para lugares fuera de EE. UU. y sus territorios no llega ninguna: que no haya notificación no significa que no haya aviso allí.",
  "Notifications go by the U.S. National Weather Service and, in Canada, by Environment Canada. For places elsewhere none come: no notification doesn't mean no warning there.":
    "Las notificaciones siguen al Servicio Nacional de Meteorología de EE. UU. y, en Canadá, a Environment Canada. Para lugares de otros países no llega ninguna: que no haya notificación no significa que no haya aviso allí.",
  "Canada's warnings in": "Avisos de Canadá en",
  "For notifications and a warning's full text. The rest of the app stays as it is.": "Para las notificaciones y el texto completo de un aviso. El resto de la app se queda como está.",
  "Canada's warnings couldn't be checked. No notification doesn't mean no warning.": "No se pudieron consultar los avisos de Canadá. Que no haya notificación no significa que no haya aviso.",
  "Canada's warnings couldn't be checked: the last list is from {ago}. No notification doesn't mean no warning.":
    "No se pudieron consultar los avisos de Canadá: la última lista es de {ago}. Que no haya notificación no significa que no haya aviso.",
  "Data source: Environment and Climate Change Canada.": "Fuente de los datos: Environment and Climate Change Canada.",
  "Its license": "Su licencia",
  "Canada's warnings last checked: {ago}.": "Última consulta de los avisos de Canadá: {ago}.",
  "Warnings for your places, and your custom alerts": "Avisos para tus lugares y tus alertas personalizadas",
  "Notify me": "Notificarme",
  "Watch my selected location": "Vigilar mi ubicación seleccionada",
  "Which alerts: warnings only, or warnings plus watches and advisories": "Qué alertas: solo avisos, o avisos más vigilancias y advertencias",
  "Which alerts": "Qué alertas",
  Warnings: "Avisos",
  "+ Watches": "+ Vigilancias",
  "Notify me about": "Notificarme sobre",
  "My custom alerts": "Mis alertas personalizadas",
  Sent: "Enviada",
  Sound: "El sonido",
  "is set in your phone's notification settings, for each kind of Storm Central's notifications.": "se ajusta en la configuración de notificaciones del teléfono, para cada tipo de notificación de Storm Central.",
  "is up to your browser and your device: look for it in their notification settings.": "depende de tu navegador y de tu dispositivo: búscalo en su configuración de notificaciones.",
  "Send a test notification": "Enviar una notificación de prueba",
  "Notifications are working. Warnings for your places will look like this.": "Las notificaciones funcionan. Los avisos para tus lugares se verán así.",
  "Couldn't show a notification. Check that Storm Central's notifications are allowed in your phone's settings.":
    "No se pudo mostrar una notificación. Revisa que las notificaciones de Storm Central estén permitidas en la configuración de tu teléfono.",
  "Off, because notifications weren't allowed. Press the switch again and choose Allow.":
    "Desactivado, porque no se permitieron las notificaciones. Pulsa otra vez el interruptor y elige Permitir.",
  "Windows is set to block Storm Central's notifications, so warnings can't reach you when the app is hidden.":
    "Windows está configurado para bloquear las notificaciones de Storm Central, así que los avisos no te llegan cuando la app está oculta.",
  "Notifications are blocked. Allow them for Storm Central in your browser or system settings.":
    "Las notificaciones están bloqueadas. Permítelas para Storm Central en la configuración de tu navegador o sistema.",
  "This browser can't show notifications.": "Este navegador no puede mostrar notificaciones.",
  "Allow notifications when your device asks, or tap Send a test notification.":
    "Permite las notificaciones cuando tu dispositivo lo pida, o toca Enviar una notificación de prueba.",
  "Checked about every 15 minutes, even when the app is closed.": "Se comprueba cada 15 minutos aproximadamente, incluso con la app cerrada.",

  // ─── Android native checker status ─────────────────────────────────────────
  "Background checks:": "Comprobaciones en segundo plano:",
  "last ran {time} ({result}).": "última ejecución {time} ({result}).",
  "last ran {time}.": "última ejecución {time}.",
  "waiting for the app to save your settings": "esperando a que la app guarde tu configuración",
  "notifications are off in Storm Central": "las notificaciones están desactivadas en Storm Central",
  "Android is blocking Storm Central's notifications": "Android está bloqueando las notificaciones de Storm Central",
  "the check failed": "la comprobación falló",
  "no places to watch": "no hay lugares que vigilar",
  "no warnings could be checked": "no se pudo comprobar ningún aviso",
  "none of the warnings you chose for {n} place": "ninguno de los avisos que elegiste para {n} lugar",
  "none of the warnings you chose for {n} places": "ninguno de los avisos que elegiste para {n} lugares",
  "{n} active warning": "{n} aviso activo",
  "{n} active warnings": "{n} avisos activos",
  "{warnings} for {n} place": "{warnings} para {n} lugar",
  "{warnings} for {n} places": "{warnings} para {n} lugares",
  "{n} notification sent": "{n} notificación enviada",
  "{n} notifications sent": "{n} notificaciones enviadas",
  "the National Weather Service doesn't cover {place}": "el Servicio Nacional de Meteorología no cubre {place}",
  "warnings for {place} failed": "no se pudieron comprobar los avisos para {place}",
  "the lightning check failed": "falló la comprobación de rayos",
  "spotter reports failed": "fallaron los reportes de observadores",
  "the morning briefing failed": "falló el resumen matutino",
  "the rain check failed": "falló la comprobación de lluvia",
  "the storm check failed": "falló la comprobación de tormentas",
  "news about your reports failed": "fallaron las novedades sobre tus reportes",
  "waiting for the first run (needs a network connection).": "esperando la primera ejecución (necesita conexión a internet).",
  "Android is blocking Storm Central's notifications. Turn them on in notification settings.":
    "Android está bloqueando las notificaciones de Storm Central. Actívalas en la configuración de notificaciones.",
  "Battery optimization can delay checks by an hour or more on some phones. Allow Storm Central to run in the background so warnings arrive on time.":
    "La optimización de batería puede retrasar las comprobaciones una hora o más en algunos teléfonos. Permite que Storm Central se ejecute en segundo plano para que los avisos lleguen a tiempo.",
  "Allow background activity": "Permitir actividad en segundo plano",
  "Notification settings": "Configuración de notificaciones",

  // ─── More notifications ────────────────────────────────────────────────────
  "More notifications": "Más notificaciones",
  "For your watched places": "Para tus lugares vigilados",
  "Rain starting soon": "Lluvia a punto de comenzar",
  "How far ahead": "Con cuánta anticipación",
  "Up to 1 hour ahead": "Hasta 1 hora antes",
  "Up to {n} min ahead": "Hasta {n} min antes",
  "A strong storm on radar (hail, rotation or heavy core) due to reach a watched place within the hour, with its arrival time. In mild weather, one that looks like only rain isn't told, so a storm can be missed.":
    "Una tormenta fuerte en el radar (granizo, rotación o núcleo intenso) que llegará a un lugar vigilado en menos de una hora, con su hora de llegada. Cuando no hace frío, si una parece ser solo lluvia, no se avisa, así que se te puede escapar una tormenta.",
  "Morning briefing": "Resumen matutino",
  "Briefing time": "Hora del resumen",
  "Lightning nearby": "Rayos cerca",
  "Strikes in the last 15 minutes (NOAA), at most every 45 minutes per place": "Rayos en los últimos 15 minutos (NOAA), como máximo cada 45 minutos por lugar",
  "Lightning distance": "Distancia de los rayos",
  "Nearby spotter reports": "Reportes de observadores cercanos",
  "Tornado, hail, wind damage, flooding or other serious reports from the last hour":
    "Reportes de tornado, granizo, daños por viento, inundación u otros graves de la última hora",
  "Spotter report distance": "Distancia de los reportes de observadores",
  "Activity on your reports": "Actividad en tus reportes",
  "When someone confirms or comments on a report you posted": "Cuando alguien confirma o comenta un reporte que publicaste",

  // ─── Saved places ──────────────────────────────────────────────────────────
  "Saved places": "Lugares guardados",
  "No notifications come for {places}, whatever is switched on below.": "Para {places} no llegan notificaciones, actives lo que actives abajo.",
  "None come for {places}: no US radar reaches there.": "Para {places} no llega ninguna: allí no alcanza ningún radar de EE. UU.",
  "Up to {n} places": "Hasta {n} lugares",
  "No notifications come for this place: only warnings of the US and Canada bring them.": "Para este lugar no llegan notificaciones: solo llegan por los avisos de EE. UU. y Canadá.",
  "Save current": "Guardar el actual",
  "No saved places": "No hay lugares guardados",
  "Save home, work or the cabin to get warnings for them wherever you are.": "Guarda tu casa, tu trabajo o la cabaña para recibir sus avisos estés donde estés.",
  "Show this place": "Mostrar este lugar",
  "Add a place": "Agregar un lugar",
  "Search a city or town": "Busca una ciudad o pueblo",
  "No places match “{term}”.": "Ningún lugar coincide con “{term}”.",
  "{n} place found": "{n} lugar encontrado",
  "{n} places found": "{n} lugares encontrados",
  "{name} is saved": "{name} se guardó",
  "{name} was removed": "{name} se quitó",

  // ─── Custom alerts ─────────────────────────────────────────────────────────
  "Custom alerts": "Alertas personalizadas",
  "Get notified when a forecast crosses your threshold, once a day per alert":
    "Recibe una notificación cuando el pronóstico cruce tu umbral, una vez al día por alerta",
  "While the app is closed, the water's temperature is estimated and the river's flow isn't known, so a bite index alert can differ from the Angler page.":
    "Mientras la app está cerrada, la temperatura del agua se estima y no se conoce el caudal del río, así que una alerta del índice de picada puede diferir de la página de Pesca.",
  "For example: wind at flight altitude below {speed}, or bite index above 70.":
    "Por ejemplo: viento a altitud de vuelo por debajo de {speed}, o índice de picada por encima de 70.",
  "Selected location ({name})": "Ubicación seleccionada ({name})",
  "Removed place": "Lugar eliminado",
  "{place}, next {n} h": "{place}, próximas {n} h",
  "Delete alert": "Eliminar alerta",
  "Added: {name}": "Agregada: {name}",
  "Deleted: {name}": "Eliminada: {name}",
  When: "Cuando",
  Is: "Está",
  Above: "Por encima de",
  Below: "Por debajo de",
  Value: "Valor",
  "Value ({unit})": "Valor ({unit})",
  At: "En",
  "Selected location": "Ubicación seleccionada",
  Within: "En las próximas",
  "{n} hours": "{n} horas",
  "Add alert": "Agregar alerta",
  "Places and alerts are stored on this device only. Notifications can be late or missed; always follow official warnings.":
    "Los lugares y las alertas se guardan solo en este dispositivo. Las notificaciones pueden llegar tarde o perderse; sigue siempre los avisos oficiales.",
  "No place is being watched: turn on Watch my selected location, or save a place.":
    "No se vigila ningún lugar: activa Vigilar mi ubicación seleccionada o guarda un lugar.",
  "Nothing is checked while Notify me is off.": "No se comprueba nada mientras Notificarme está desactivado.",
  "While Storm Central is open, warnings are checked every 2 minutes, custom alerts every 30 and the rest every 5 (installed on a computer, the app can keep checking from the tray).":
    "Mientras Storm Central está abierto, los avisos se comprueban cada 2 minutos, las alertas personalizadas cada 30 y lo demás cada 5 (instalada en una computadora, la app puede seguir revisando desde la bandeja).",
  "Keep the window open: this desktop shows no tray icons, so closing it quits Storm Central, and no warnings are checked.":
    "Deja la ventana abierta: este escritorio no muestra íconos en la bandeja, así que al cerrarla se cierra Storm Central y no se comprueba ningún aviso.",
  "While Storm Central is open, warnings are checked every 2 minutes, custom alerts every 30 and the rest every 5.":
    "Mientras Storm Central está abierto, los avisos se comprueban cada 2 minutos, las alertas personalizadas cada 30 y lo demás cada 5.",
  "No place is being watched now.": "Ahora no se vigila ningún lugar.",
  "Save {name}": "Guardar {name}",
  "Notify me about (used once Notify me is on)": "Notificarme sobre (se usa cuando Notificarme está activado)",
  "Also turned on: {what}": "También se activó: {what}",
  "Waiting for Notify me": "En espera de Notificarme",
  "Notifications are blocked": "Las notificaciones están bloqueadas",
  "Waiting for you to allow notifications": "En espera de que permitas las notificaciones",
  "Waiting for a place to watch": "En espera de un lugar que vigilar",
  "When rain or snow is about to start at {place}, once per spell (15-minute forecast)":
    "Cuando la lluvia o la nieve está por comenzar en {place}, una vez por episodio (pronóstico cada 15 minutos)",
  "Today's high and low, rain chance and anything notable at {place}, once a day":
    "La máxima y la mínima de hoy en {place}, la probabilidad de lluvia y cualquier cosa destacable, una vez al día",
  "For your own reports on the spotter network.": "Para tus propios reportes en la red de observadores.",
  "{metric}: never above {value}": "{metric}: nunca por encima de {value}",
  "{metric}: never below {value}": "{metric}: nunca por debajo de {value}",
  "{metric}: always above {value}": "{metric}: siempre por encima de {value}",
  "{metric}: always below {value}": "{metric}: siempre por debajo de {value}",
  "Paused: Notify me is off": "En pausa: Notificarme está desactivado",
  "Paused: My custom alerts is off": "En pausa: Mis alertas personalizadas está desactivado",
  "Paused: notifications are blocked": "En pausa: las notificaciones están bloqueadas",
  "Paused: notifications aren't allowed yet": "En pausa: aún no se permiten las notificaciones",
  "Places and alerts are synced with your account. Notifications can be late or missed; always follow official warnings.":
    "Los lugares y las alertas se sincronizan con tu cuenta. Las notificaciones pueden llegar tarde o perderse; sigue siempre los avisos oficiales.",
  // Fast warnings (alerts/fast-warnings.tsx, native/push-trial.ts)
  "Fast warnings (trial)": "Avisos rápidos (ensayo)",
  "Fast warnings need Google Play services, which this phone doesn't have. The regular check goes on.":
    "Los avisos rápidos necesitan los servicios de Google Play, que este teléfono no tiene. La comprobación habitual sigue.",
  "Our server wakes the phone for a new warning, usually a minute or two after it's issued. It can be late or never arrive, and this is not an official warning system. The regular check stays on as a backup.":
    "Nuestro servidor despierta el teléfono cuando hay un aviso nuevo, normalmente uno o dos minutos después de emitirse. Puede llegar tarde o no llegar nunca, y esto no es un sistema oficial de avisos. La comprobación habitual sigue activa como respaldo.",
  "Google hasn't answered yet. The phone asks again within the hour.": "Google aún no ha respondido. El teléfono vuelve a preguntar en menos de una hora.",
  "Our server couldn't set it up yet. The phone tries again by itself.": "Nuestro servidor aún no pudo configurarlo. El teléfono lo intenta de nuevo por sí solo.",
  "Our server isn't sending warnings right now. The regular check goes on.": "Nuestro servidor no está enviando avisos ahora. La comprobación habitual sigue.",
  "This phone couldn't set it up. The phone tries again by itself.": "Este teléfono no pudo configurarlo. Lo intenta de nuevo por sí solo.",
  "Our server didn't know this phone any more. The phone is registering again, so try once more in a minute.":
    "Nuestro servidor ya no conocía este teléfono. El teléfono se está registrando de nuevo; vuelve a probar en un minuto.",
  "That was the last test for this hour.": "Esa fue la última prueba de esta hora.",
  "The test couldn't be sent. Check the connection and try again.": "No se pudo enviar la prueba. Revisa la conexión e inténtalo de nuevo.",
  "Off. The phone keeps asking our server to forget it until the server confirms.":
    "Desactivado. El teléfono sigue pidiendo a nuestro servidor que lo olvide hasta que el servidor lo confirme.",
  "Paused, because notifications are off.": "En pausa, porque las notificaciones están desactivadas.",
  "Ready.": "Listo.",
  "Getting ready. This needs a connection.": "Preparándose. Necesita conexión.",
  "The test arrived {n} s after it was sent.": "La prueba llegó {n} s después de enviarse.",
  "It's sent in a minute. You can lock the phone now.": "Se envía en un minuto. Ya puedes bloquear el teléfono.",
  "Sent. Waiting for it to arrive.": "Enviada. Esperando a que llegue.",
  "The test hasn't arrived yet. It may still come.": "La prueba aún no ha llegado. Todavía puede llegar.",
  "Send a test": "Enviar una prueba",
  "Send a test in a minute": "Enviar una prueba en un minuto",
  "Also follow places with warnings right now": "Seguir también lugares con avisos ahora mismo",
  "Only for the trial. Their messages show up silently as a trial, never as a warning. The phone picks new places every hour.":
    "Solo para el ensayo. Sus mensajes aparecen en silencio como ensayo, nunca como aviso. El teléfono elige lugares nuevos cada hora.",
  "Following now: {n}": "Siguiendo ahora: {n}",
  "Messages so far": "Mensajes hasta ahora",
  Phone: "Teléfono",
  Arrived: "Llegaron",
  "In 30 s": "En 30 s",
  Slowest: "El más lento",
  "Screen on": "Pantalla encendida",
  "Screen off": "Pantalla apagada",
  "Deep sleep": "Sueño profundo",
  "Battery saver": "Ahorro de batería",
  "Mobile data": "Datos móviles",
  "Restarted, app not opened": "Reiniciado, sin abrir la app",
  "All messages": "Todos los mensajes",
  Passed: "Superado",
  "Not passed": "No superado",
  "Not treated as urgent: {n}": "No tratados como urgentes: {n}",
  "Warnings that arrived: {n}. Of those, with something to show: {shown}. Never arrived: {missed}.":
    "Avisos que llegaron: {n}. De ellos, con algo que mostrar: {shown}. No llegaron nunca: {missed}.",
  "Tests sent: {sent}. Arrived: {n}.": "Pruebas enviadas: {sent}. Llegaron: {n}.",
  "Messages the phone couldn't read: {n}": "Mensajes que el teléfono no pudo leer: {n}",
  "Longest pause between two regular checks: {n} min": "Pausa más larga entre dos comprobaciones habituales: {n} min",
  "Copy the results": "Copiar los resultados",
  "Count from zero": "Contar desde cero",
  "Couldn't copy the results.": "No se pudieron copiar los resultados.",
  // The alarm for tornado warnings (alerts/night-alarm.tsx). Its name and its button are NightRules.java's.
  "Wake me for tornado warnings": "Despiértame con los avisos de tornado",
  "An alarm that rings over the lock screen, also on silent, when one of your saved places in the U.S. is inside a tornado warning, an extreme wind warning or a flash flood emergency. Day and night, until you press “I'm awake” or for 5 minutes.":
    "Una alarma que suena sobre la pantalla de bloqueo, también en silencio, cuando uno de tus lugares guardados en EE. UU. está dentro de un aviso de tornado, un aviso de vientos extremos o una emergencia de inundaciones repentinas. De día y de noche, hasta que tocas «Ya desperté» o durante 5 minutos.",
  "Only an extra. The alarm can come late or not at all.": "Es solo una ayuda más. La alarma puede llegar tarde o no sonar.",
  "Warnings usually reach this phone a minute or two after they're issued, but not always.":
    "Los avisos suelen llegar a este teléfono uno o dos minutos después de emitirse, pero no siempre.",
  "Without fast warnings, Android checks only about every 15 minutes, and less often while the phone sleeps. A tornado can be there sooner.":
    "Sin los avisos rápidos, Android solo comprueba cada 15 minutos, más o menos, y con menos frecuencia mientras el teléfono duerme. Un tornado puede llegar antes.",
  "After the phone restarts, also for an update at night, nothing is checked until you unlock it once. After a force stop, nothing is checked until you open Storm Central.":
    "Después de reiniciarse el teléfono, también por una actualización de noche, no se comprueba nada hasta que lo desbloqueas una vez. Si fuerzas la detención de la app, no se comprueba nada hasta que abres Storm Central.",
  "If you switch this on while a warning is already in effect, it rings for that one only if it gets worse.":
    "Si la activas cuando ya hay un aviso vigente, solo suena por ese aviso si empeora.",
  "Look here again before a night with storms: this only shows how the phone is set right now. Leave it on the charger, as Battery Saver can turn on by itself.":
    "Vuelve a mirar aquí antes de una noche con tormentas: esto solo muestra cómo está configurado el teléfono ahora. Déjalo cargando, porque el Ahorro de batería puede activarse solo.",
  "Keep Wireless Emergency Alerts on in the phone's settings. A weather radio with an alarm is the safest way to be woken.":
    "Deja activadas las Alertas Inalámbricas de Emergencia en los ajustes del teléfono. Una radio meteorológica con alarma es la forma más segura de despertarte.",
  "Rings for: {places}": "Suena por: {places}",
  "This alarm needs Android 8 or newer.": "Esta alarma necesita Android 8 o posterior.",
  "In the way right now: {n}": "Impedimentos ahora mismo: {n}",
  "Nothing in the way right now.": "Ahora mismo nada lo impide.",
  "It needs a connection, so not flight mode. If the phone has a sleep schedule or other Do Not Disturb rules, let alarms through there too. During a call it may ring only afterwards.":
    "Necesita conexión, así que nada de modo avión. Si el teléfono tiene un horario de sueño u otras reglas de No molestar, deja pasar las alarmas también ahí. Durante una llamada puede que suene solo después.",
  "Samsung phones put apps to sleep that nobody opens for a few days. In the phone's settings, under Battery and Background usage limits, add Storm Central to the apps that never sleep.":
    "Los teléfonos Samsung suspenden las apps que nadie abre durante unos días. En los ajustes del teléfono, en Batería y Límites de uso en segundo plano, agrega Storm Central a las apps que nunca se suspenden.",
  "It rings only for saved places, not for one you just look at, and none is saved.": "Solo suena por los lugares guardados, no por uno que solo miras, y no hay ninguno guardado.",
  "Android puts away apps that nobody opens for a few months. Then nothing is checked and nothing rings. On the app's page, switch off the setting for unused apps.":
    "Android suspende las apps que nadie abre durante unos meses. Entonces no se comprueba nada y nada suena. En la página de la app, desactiva el ajuste para apps sin usar.",
  "The phone has no connection, or is in flight mode. No warning gets through.": "El teléfono no tiene conexión o está en modo avión. No llega ningún aviso.",
  "Connection settings": "Ajustes de conexión",
  "Notify me is off, so nothing is checked.": "Notificarme está desactivado, así que no se comprueba nada.",
  "Turn on Notify me": "Activar Notificarme",
  "Switched off under Notify me about, so the alarm doesn't ring for it: {what}.": "Desactivado en Notificarme sobre, así que la alarma no suena por ello: {what}.",
  "Turn on": "Activar",
  "Storm Central's notifications are off, so nothing can ring.": "Las notificaciones de Storm Central están desactivadas, así que nada puede sonar.",
  "The alarm's own notification category is off or has no sound.": "La categoría de notificaciones de la alarma está desactivada o no tiene sonido.",
  "The alarm's own notification category is set low, so it can't open over the lock screen.":
    "La categoría de notificaciones de la alarma tiene poca prioridad, así que no puede abrirse sobre la pantalla de bloqueo.",
  "Do Not Disturb is on and silences everything, alarms too.": "No molestar está activado y silencia todo, también las alarmas.",
  "Do Not Disturb is on and doesn't let alarms through.": "No molestar está activado y no deja pasar las alarmas.",
  "Do Not Disturb doesn't let alarms through. When it turns on, this alarm is silent.": "No molestar no deja pasar las alarmas. Cuando se activa, esta alarma no suena.",
  "The alarm volume is all the way down.": "El volumen de las alarmas está al mínimo.",
  "The alarm volume is below half.": "El volumen de las alarmas está por debajo de la mitad.",
  "Android doesn't let Storm Central run in the background, so nothing is checked while it's closed.":
    "Android no deja que Storm Central funcione en segundo plano, así que no se comprueba nada mientras está cerrada.",
  "Battery optimization can delay the checks by an hour or more. After about a week without opening Storm Central, Android may check only once a day.":
    "La optimización de batería puede retrasar las comprobaciones una hora o más. Tras una semana, más o menos, sin abrir Storm Central, puede que Android solo compruebe una vez al día.",
  "Android doesn't let the alarm open over the lock screen. It rings, but only as a notification, and the next sound from another app ends it.":
    "Android no deja que la alarma se abra sobre la pantalla de bloqueo. Suena, pero solo como notificación, y el siguiente sonido de otra app la corta.",
  "Alarm category settings": "Ajustes de la categoría",
  "Do Not Disturb is on, and this phone doesn't tell whether it lets alarms through. Look there.": "No molestar está activado y este teléfono no dice si deja pasar las alarmas. Revísalo ahí.",
  "Do Not Disturb settings": "Ajustes de No molestar",
  "Battery Saver is on. It can hold back checks and messages, so a warning can come late or not at all.":
    "El Ahorro de batería está activado. Puede retener comprobaciones y mensajes, así que un aviso puede llegar tarde o no llegar.",
  "Battery Saver settings": "Ajustes del Ahorro de batería",
  "Without Wi-Fi, Android gives Storm Central no data in the background, so nothing is checked while it's closed. Allow it unrestricted data.":
    "Sin wifi, Android no le da datos a Storm Central en segundo plano, así que no se comprueba nada mientras está cerrada. Permítele datos sin restricciones.",
  "Data settings": "Ajustes de datos",
  "Sound settings": "Ajustes de sonido",
  "App settings": "Ajustes de la app",
  "Allow it": "Permitirlo",
  "Couldn't open that page. Look for it in the phone's settings.": "No se pudo abrir esa página. Búscala en los ajustes del teléfono.",
  "Try it now": "Probarla ahora",
  "Rings in 10 seconds, as loud as a real one, and says TEST.": "Suena en 10 segundos, tan fuerte como una de verdad, y dice PRUEBA.",
  "It rings in {n} s. Lock the phone now.": "Suena en {n} s. Bloquea el teléfono ahora.",
  "It rings in 10 seconds. Lock the phone now.": "Suena en 10 segundos. Bloquea el teléfono ahora.",
  "The test rang.": "La prueba sonó.",
  "It's about to ring.": "Está a punto de sonar.",
  "The test rang {time}.": "La prueba sonó {time}.",
  "The test hasn't rung. See what's in the way, or look for a battery setting for Storm Central in the phone's settings.":
    "La prueba no ha sonado. Mira qué lo impide, o busca un ajuste de batería para Storm Central en los ajustes del teléfono.",
};
