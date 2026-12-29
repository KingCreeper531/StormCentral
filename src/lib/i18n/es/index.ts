/**
 * Spanish (Latin American, US conventions). One file per area of the app so
 * each can be edited on its own; keys are the exact English text, values the
 * Spanish. A key in several files must have the same Spanish everywhere.
 *
 * Style: address the person as "tú" (Abre, Toca, Tu reporte), sentence case,
 * short UI labels. Keep untranslated: Storm Central, NWS, NOAA, SPC, NEXRAD,
 * IEM, Open-Meteo, GitHub, unit symbols (°F, mph, km/h, in, mm, hPa, inHg).
 *
 * Glossary (use these, consistently):
 *   Warning = Aviso · Watch = Vigilancia · Advisory = Advertencia · Statement = Comunicado
 *   Alert(s) = Alerta(s) · Notification(s) = Notificación(es) · Custom alert = Alerta personalizada
 *   Forecast = Pronóstico · Hourly forecast = Pronóstico por hora · 10-day forecast = Pronóstico de 10 días
 *   Current conditions = Condiciones actuales · Feels like = Sensación térmica
 *   High / Low = Máxima / Mínima (short: Máx / Mín) · Humidity = Humedad · Dew point = Punto de rocío
 *   Pressure = Presión · Visibility = Visibilidad · UV index = Índice UV · Cloud cover = Nubosidad
 *   Wind = Viento · Gusts = Ráfagas · Precipitation = Precipitación · Rain = Lluvia · Snow = Nieve
 *   Thunderstorm = Tormenta eléctrica · Severe = Severo/a · Hail = Granizo · Lightning = Rayos
 *   Tornado = Tornado · Funnel cloud = Nube embudo · Flood/Flooding = Inundación · Flash flood = Inundación repentina
 *   Storm cell = Celda de tormenta · Mesocyclone = Mesociclón · Tornado vortex signature = Firma de vórtice tornádico
 *   Radar = Radar · Satellite = Satélite · Outlook = Perspectiva · Risk = Riesgo
 *   Sunrise / Sunset = Amanecer / Atardecer · Moon phase = Fase lunar · Air quality = Calidad del aire
 *   Spotter = Observador · Spotter Network = Red de observadores · Report (noun) = Reporte
 *   Post a report = Publicar un reporte · Confirm = Confirmar · Comment = Comentario/Comentar
 *   Block = Bloquear · Moderation = Moderación · Profile = Perfil · Rank = Rango
 *   Settings = Configuración · Account = Cuenta · Sign in = Iniciar sesión · Sign out = Cerrar sesión
 *   Create account = Crear cuenta · Password = Contraseña · Username = Nombre de usuario · Email = Correo electrónico
 *   Save = Guardar · Cancel = Cancelar · Delete = Eliminar · Remove = Quitar · Close = Cerrar · Retry/Try again = Reintentar
 *   Loading = Cargando · Search = Buscar · Saved places = Lugares guardados · My location = Mi ubicación
 *   Mode names: Daily = Hoy · Radar = Radar · UAV pilot = Drones · Angler = Pesca · Air quality = Calidad del aire
 *   Theme = Tema · Light / Dark / System = Claro / Oscuro / Sistema · Units = Unidades · Widget = Widget
 *   Update = Actualizar (noun: Actualización) · Download = Descargar · Install = Instalar
 */
import { ADDONS } from "./addons";
import { ALERTS } from "./alerts";
import { AUTO_OUTLOOK } from "./auto-outlook";
import { AVIATION } from "./aviation";
import { BROADCAST } from "./broadcast";
import { CANADA_EVENTS } from "./canada-events";
import { COMMON } from "./common";
import { COMMUNITY } from "./community";
import { DAILY } from "./daily";
import { DRIVE } from "./drive";
import { EVENTS } from "./events";
import { GAUGE } from "./gauge";
import { GUIDE } from "./guide";
import { HISTORY } from "./history";
import { LAYERS } from "./layers";
import { LIB } from "./lib";
import { MAP } from "./map";
import { MAP_DETAIL } from "./map-detail";
import { SURGE } from "./surge";
import { WATER_MARKS } from "./water-marks";
import { MARINE } from "./marine";
import { MODES } from "./modes";
import { NEXT_HOUR } from "./next-hour";
import { NEWS } from "./news";
import { NOTIFY } from "./notify";
import { OPENING } from "./opening";
import { PAST_TORNADOES } from "./past-tornadoes";
import { PRACTICE } from "./practice";
import { PRIVACY } from "./privacy";
import { PRO } from "./pro";
import { PUSH } from "./push";
import { RADAR } from "./radar";
import { SENTENCES } from "./sentences";
import { OUTLOOK_RECORD } from "./outlook-record";
import { RECORD } from "./record";
import { SETTINGS } from "./settings";
import { SHELL } from "./shell";
import { keepTitle } from "./title";
import { WHAT_CAME } from "./what-came";
import { WORLD } from "./world";

export { fillEs } from "./fill";

export const ES: Readonly<Record<string, string>> = {
  ...LIB,
  ...EVENTS,
  ...CANADA_EVENTS,
  ...COMMON,
  ...SHELL,
  ...DAILY,
  ...MODES,
  ...RADAR,
  ...MAP,
  ...MAP_DETAIL,
  ...SURGE,
  ...WATER_MARKS,
  ...MARINE,
  ...COMMUNITY,
  ...SETTINGS,
  ...ALERTS,
  ...NOTIFY,
  ...PUSH,
  ...PRO,
  ...GAUGE,
  ...GUIDE,
  ...AVIATION,
  ...BROADCAST,
  ...NEWS,
  ...HISTORY,
  ...PAST_TORNADOES,
  ...OUTLOOK_RECORD,
  ...WHAT_CAME,
  ...WORLD,
  ...RECORD,
  ...OPENING,
  ...ADDONS,
  ...PRACTICE,
  ...PRIVACY,
  ...SENTENCES,
  ...LAYERS,
  ...AUTO_OUTLOOK,
  ...DRIVE,
  ...NEXT_HOUR,
};

// Whoever loads these words shows them. (Not the service worker and Android's runner: they have no page.)
if (typeof document !== "undefined" && document.head) keepTitle();
