package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Notification language for the native side: the app's choice, saved in the
 * page's config ({@code lang}, see lib/alerting/types.ts), else the phone's.
 * Wording matches src/lib/i18n/es/notify.ts.
 * Nothing of Android in here, so what uses it is tested without a phone.
 */
final class Lang {

    private Lang() {}

    /** True when notifications should be in Spanish. {@code cfg}: {@link AlertsWorker#readConfig}. */
    static boolean spanish(JSONObject cfg) {
        String lang = cfg == null ? "" : WarningRules.str(cfg, "lang");
        if (lang.isEmpty()) lang = Locale.getDefault().getLanguage();
        return lang.startsWith("es");
    }

    /** {@code pick(es, "Lightning near {place}", "Rayos cerca de {place}")} */
    static String pick(boolean es, String en, String spanish) {
        return es ? spanish : en;
    }

    /** Fills {name} placeholders: fill("Hoy en {place}", "place", name). "las {time}" is "la 1:05 p. m." at one o'clock and "en unos {n} min" "en 1 min", as in i18n/core.ts. */
    static String fill(String template, Object... pairs) {
        String s = template;
        for (int i = 0; i + 1 < pairs.length; i += 2) {
            String value = String.valueOf(pairs[i + 1]);
            if (value.matches("(?s)0?1[:\\s].*")) s = s.replace("las {" + pairs[i] + "}", "la {" + pairs[i] + "}");
            if (value.equals("1")) s = s.replace("unos {" + pairs[i] + "}", "{" + pairs[i] + "}");
            s = s.replace("{" + pairs[i] + "}", value);
        }
        return s;
    }

    /** "3:30 PM" or "3:30 p. m." */
    static String ampm(boolean es, boolean am) {
        return es ? (am ? "a. m." : "p. m.") : (am ? "AM" : "PM");
    }

    private static final Map<String, String> EVENTS = new HashMap<>();

    static {
        // NWS's own Spanish terms: Warning = Aviso, Watch = Vigilancia, Advisory = Advertencia. Keep in step with src/lib/i18n/nws-events.ts.
        String[][] pairs = {
                {"Tornado Warning", "Aviso de tornado"},
                {"Tornado Watch", "Vigilancia de tornado"},
                {"Tornado Emergency", "Emergencia de tornado"},
                {"Severe Thunderstorm Warning", "Aviso de tormenta eléctrica severa"},
                {"Severe Thunderstorm Watch", "Vigilancia de tormenta eléctrica severa"},
                {"Flash Flood Warning", "Aviso de inundaciones repentinas"},
                {"Flash Flood Watch", "Vigilancia de inundaciones repentinas"},
                {"Flash Flood Emergency", "Emergencia de inundaciones repentinas"},
                {"Flood Warning", "Aviso de inundación"},
                {"Flood Watch", "Vigilancia de inundación"},
                {"Flood Advisory", "Advertencia de inundación"},
                {"Flood Statement", "Comunicado de inundación"},
                {"Flash Flood Statement", "Comunicado de inundaciones repentinas"},
                {"Coastal Flood Warning", "Aviso de inundación costera"},
                {"Coastal Flood Watch", "Vigilancia de inundación costera"},
                {"Coastal Flood Advisory", "Advertencia de inundación costera"},
                {"Hurricane Warning", "Aviso de huracán"},
                {"Hurricane Watch", "Vigilancia de huracán"},
                {"Typhoon Warning", "Aviso de tifón"},
                {"Typhoon Watch", "Vigilancia de tifón"},
                {"Typhoon Local Statement", "Comunicado local de tifón"},
                {"Hurricane Local Statement", "Comunicado local de huracán"},
                {"Tropical Cyclone Local Statement", "Comunicado local de ciclón tropical"},
                {"Coastal Flood Statement", "Comunicado de inundación costera"},
                {"Lakeshore Flood Warning", "Aviso de inundación a orillas del lago"},
                {"Lakeshore Flood Watch", "Vigilancia de inundación a orillas del lago"},
                {"Lakeshore Flood Advisory", "Advertencia de inundación a orillas del lago"},
                {"Lakeshore Flood Statement", "Comunicado de inundación a orillas del lago"},
                {"Volcano Warning", "Aviso de volcán"},
                {"Earthquake Warning", "Aviso de terremoto"},
                {"Ashfall Warning", "Aviso de caída de ceniza"},
                {"Ashfall Advisory", "Advertencia de caída de ceniza"},
                {"Blowing Dust Warning", "Aviso de polvo levantado por el viento"},
                {"Blowing Dust Advisory", "Advertencia de polvo levantado por el viento"},
                {"Hard Freeze Warning", "Aviso de congelación fuerte"},
                {"Hard Freeze Watch", "Vigilancia de congelación fuerte"},
                {"Excessive Heat Watch", "Vigilancia de calor excesivo"},
                {"Wind Chill Watch", "Vigilancia de sensación térmica"},
                {"Avalanche Watch", "Vigilancia de avalancha"},
                {"Avalanche Advisory", "Advertencia de avalancha"},
                {"Heavy Freezing Spray Warning", "Aviso de fuerte rocío marino congelado"},
                {"Heavy Freezing Spray Watch", "Vigilancia de fuerte rocío marino congelado"},
                {"Hazardous Seas Warning", "Aviso de mar peligroso"},
                {"Hazardous Seas Watch", "Vigilancia de mar peligroso"},
                {"Brisk Wind Advisory", "Advertencia de viento vigoroso"},
                {"Lake Wind Advisory", "Advertencia de viento en lagos"},
                {"Marine Weather Statement", "Comunicado del tiempo marítimo"},
                {"Shelter In Place Warning", "Aviso de refugiarse en el lugar"},
                {"Civil Danger Warning", "Aviso de peligro civil"},
                {"Nuclear Power Plant Warning", "Aviso de planta nuclear"},
                {"Radiological Hazard Warning", "Aviso de peligro radiológico"},
                {"Hazardous Materials Warning", "Aviso de materiales peligrosos"},
                {"Fire Warning", "Aviso de incendio"},
                {"Law Enforcement Warning", "Aviso de la policía"},
                {"Local Area Emergency", "Emergencia local"},
                {"Dam Break Emergency", "Emergencia por rotura de presa"},
                {"Child Abduction Emergency", "Emergencia por secuestro de un menor"},
                {"Blue Alert", "Alerta azul"},
                {"Low Water Advisory", "Advertencia de nivel bajo del agua"},
                {"Thunderstorm Warning", "Aviso de tormenta eléctrica"},
                {"Hazardous Weather Outlook", "Perspectiva de tiempo peligroso"},
                {"Hydrologic Outlook", "Perspectiva hidrológica"},
                {"Short Term Forecast", "Pronóstico a corto plazo"},
                {"Administrative Message", "Mensaje administrativo"},
                {"Extreme Fire Danger", "Peligro extremo de incendio"},
                {"Air Stagnation Advisory", "Advertencia de aire estancado"},
                {"Tropical Storm Warning", "Aviso de tormenta tropical"},
                {"Tropical Storm Watch", "Vigilancia de tormenta tropical"},
                {"Storm Surge Warning", "Aviso de marejada ciclónica"},
                {"Storm Surge Watch", "Vigilancia de marejada ciclónica"},
                {"Winter Storm Warning", "Aviso de tormenta invernal"},
                {"Winter Storm Watch", "Vigilancia de tormenta invernal"},
                {"Winter Weather Advisory", "Advertencia de condiciones invernales"},
                {"Blizzard Warning", "Aviso de ventisca"},
                {"Snow Squall Warning", "Aviso de turbonada de nieve"},
                {"Lake Effect Snow Warning", "Aviso de nieve por efecto de lago"},
                {"Avalanche Warning", "Aviso de avalancha"},
                {"Ice Storm Warning", "Aviso de tormenta de hielo"},
                {"Extreme Cold Warning", "Aviso de frío extremo"},
                {"Extreme Cold Watch", "Vigilancia de frío extremo"},
                {"Cold Weather Advisory", "Advertencia de tiempo frío"},
                {"Wind Chill Warning", "Aviso de sensación térmica"},
                {"Wind Chill Advisory", "Advertencia de sensación térmica"},
                {"Freeze Warning", "Aviso de congelación"},
                {"Freeze Watch", "Vigilancia de congelación"},
                {"Frost Advisory", "Advertencia de escarcha"},
                {"Excessive Heat Warning", "Aviso de calor excesivo"},
                {"Extreme Heat Warning", "Aviso de calor extremo"},
                {"Extreme Heat Watch", "Vigilancia de calor extremo"},
                {"Heat Advisory", "Advertencia de calor"},
                {"High Wind Warning", "Aviso de vientos fuertes"},
                {"High Wind Watch", "Vigilancia de vientos fuertes"},
                {"Wind Advisory", "Advertencia de viento"},
                {"Extreme Wind Warning", "Aviso de vientos extremos"},
                {"Red Flag Warning", "Aviso de bandera roja"},
                {"Fire Weather Watch", "Vigilancia de incendios"},
                {"Dense Fog Advisory", "Advertencia de niebla densa"},
                {"Freezing Fog Advisory", "Advertencia de niebla helada"},
                {"Dense Smoke Advisory", "Advertencia de humo denso"},
                {"Dust Storm Warning", "Aviso de tormenta de polvo"},
                {"Dust Advisory", "Advertencia de polvo"},
                {"Air Quality Alert", "Alerta de calidad del aire"},
                {"Evacuation Immediate", "Evacuación inmediata"},
                {"Evacuation Ordered", "Orden de evacuación"},
                {"Civil Emergency Message", "Mensaje de emergencia civil"},
                {"Special Weather Statement", "Comunicado especial del tiempo"},
                {"Severe Weather Statement", "Comunicado de tiempo severo"},
                {"Small Craft Advisory", "Advertencia para embarcaciones pequeñas"},
                {"Special Marine Warning", "Aviso marítimo especial"},
                {"Gale Warning", "Aviso de vientos de galerna"},
                {"Gale Watch", "Vigilancia de vientos de galerna"},
                {"Storm Warning", "Aviso de vientos de tormenta"},
                {"Beach Hazards Statement", "Comunicado de peligros en la playa"},
                {"Rip Current Statement", "Comunicado de corrientes marinas"},
                {"High Surf Advisory", "Advertencia de oleaje fuerte"},
                {"High Surf Warning", "Aviso de oleaje fuerte"},
                {"Tsunami Warning", "Aviso de tsunami"},
                {"Tsunami Watch", "Vigilancia de tsunami"},
                {"Tsunami Advisory", "Advertencia de tsunami"},
                {"Hurricane Force Wind Warning", "Aviso de vientos con fuerza de huracán"},
                {"Hurricane Force Wind Watch", "Vigilancia de vientos con fuerza de huracán"},
                {"Storm Watch", "Vigilancia de vientos de tormenta"},
                {"Freezing Spray Advisory", "Advertencia de rocío marino congelado"},
                {"Mesoscale Discussion", "Discusión de mesoescala"},
                {"Mesoscale Precipitation Discussion", "Discusión de mesoescala sobre precipitación"},
                {"911 Telephone Outage", "Falla del servicio telefónico 911"},
        };
        for (String[] p : pairs) EVENTS.put(p[0], p[1]);
    }

    /** An NWS event name in Spanish when we know it, else as sent. */
    static String event(boolean es, String event) {
        if (!es) return event;
        String t = EVENTS.get(event);
        return t == null ? event : t;
    }
}
