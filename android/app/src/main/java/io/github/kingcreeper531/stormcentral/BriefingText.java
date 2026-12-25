package io.github.kingcreeper531.stormcentral;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** What the morning briefing says. Nothing of Android in here, so it's tested without a phone. */
final class BriefingText {

    private BriefingText() {}

    /** {@code warned}: a red or orange warning or a storm watch is in effect there, and nothing here promises dry weather (briefingText in extras.ts). */
    static String of(JSONObject cfg, StoredForecast.Today t, boolean h24, boolean warned) {
        boolean f = Units.fahrenheit(cfg);
        boolean es = Lang.spanish(cfg);
        String wind = Units.of(cfg, "wind", "mph");

        StringBuilder s = new StringBuilder();
        int pop = t.pop;
        String what = !es ? t.what : "snow".equals(t.what) ? "nieve" : "freezing rain".equals(t.what) ? "lluvia helada" : "rain or snow".equals(t.what) ? "lluvia o nieve" : "lluvia";
        boolean unsaid = warned && pop >= 0 && pop < t.some;
        if (t.code >= 0 && !unsaid) s.append(t.runs.length > 1 ? course(t, es, h24) : es ? describeEs(t.code) : describe(t.code)).append(". ");
        double hi = t.hiC;
        double lo = t.loC;
        if (!Double.isNaN(hi) && !Double.isNaN(lo)) {
            s.append(Lang.fill(Lang.pick(es, "High {hi}, low {lo}.", "Máxima de {hi}, mínima de {lo}."), "hi", temp(hi, f), "lo", temp(lo, f))).append(" ");
        } else if (!Double.isNaN(hi)) {
            s.append(Lang.fill(Lang.pick(es, "High {hi}.", "Máxima de {hi}."), "hi", temp(hi, f))).append(" ");
        }

        if (pop < 0) {
            s.append(Lang.pick(es, "No data on the chance of rain.", "Sin datos sobre la probabilidad de lluvia.")).append(" ");
        } else if (pop >= t.some) {
            String peak = t.rainHour < 0 ? null : hourText(t.rainHour, es, h24);
            s.append(peak != null && pop >= 40
                    ? Lang.fill(Lang.pick(es, "{pop}% chance of {what}, most likely around {time}.", "{pop}% de probabilidad de {what}, sobre todo cerca de las {time}."), "pop", pop, "what", what, "time", peak)
                    : Lang.fill(Lang.pick(es, "{pop}% chance of {what}.", "{pop}% de probabilidad de {what}."), "pop", pop, "what", what)).append(" ");
        } else if (!unsaid) {
            // Under 5 % "none" is fair, as on the page (NO_CHANCE in lib/day-chance.ts).
            s.append(Lang.fill(pop < 5 && !t.wet ? Lang.pick(es, "No {what} expected.", "No se espera {what}.") : Lang.pick(es, "Little chance of {what}.", "Poca probabilidad de {what}."), "what", what)).append(" ");
        }
        double gust = t.gustKmh;
        if (!Double.isNaN(gust) && gust >= 40) s.append(Lang.fill(Lang.pick(es, "Gusts to {wind}.", "Ráfagas de hasta {wind}."), "wind", Units.wind(gust, wind))).append(" ");
        double uv = t.uv;
        if (!Double.isNaN(uv) && uv >= 6) {
            s.append(Lang.fill(uv >= 8 ? Lang.pick(es, "UV {uv} (very high).", "UV {uv} (muy alto).") : Lang.pick(es, "UV {uv} (high).", "UV {uv} (alto)."), "uv", Math.round(uv))).append(" ");
        }
        // A Spanish hour ends in a dot of its own.
        return s.toString().trim().replace(". m..", ". m.");
    }

    /** "Rain, then snow from 9 AM": dayWords in lib/weather/day-rain.ts, word for word. */
    private static String course(StoredForecast.Today t, boolean es, boolean h24) {
        String first = t.runs[0];
        List<String> kinds = new ArrayList<>();
        int danger = -1;
        for (int i = 0; i < t.runs.length; i++) {
            if (!kinds.contains(t.runs[i])) kinds.add(t.runs[i]);
            if (danger < 0 && ("ice".equals(t.runs[i]) || "storm".equals(t.runs[i]))) danger = i;
        }
        if (t.runs.length > 3 || kinds.size() < t.runs.length) {
            if (danger > 0) {
                return Lang.fill(Lang.pick(es, "{first}, {then} from {time}", "{first}, {then} desde {time}"),
                        "first", title(name(first, es)), "then", name(t.runs[danger], es), "time", fromHour(t.runHours[danger], es, h24));
            }
            return Lang.fill(Lang.pick(es, "{first} and {then}", "{first} y {then}"), "first", title(name(kinds.get(0), es)), "then", name(kinds.get(1), es));
        }
        String text = title(name(first, es));
        for (int i = 1; i < t.runs.length; i++) {
            text = Lang.fill(Lang.pick(es, "{first}, then {then} from {time}", "{first}, luego {then} desde {time}"),
                    "first", text, "then", name(t.runs[i], es), "time", fromHour(t.runHours[i], es, h24));
        }
        return text;
    }

    private static String name(String kind, boolean es) {
        switch (kind) {
            case "snow": return es ? "nieve" : "snow";
            case "ice": return es ? "lluvia helada" : "freezing rain";
            case "storm": return es ? "tormentas eléctricas" : "thunderstorms";
            default: return es ? "lluvia" : "rain";
        }
    }

    private static String title(String name) {
        return name.substring(0, 1).toUpperCase(Locale.ROOT) + name.substring(1);
    }

    /** Spanish hours have an article: "las 9 a. m.", "la 1 p. m.". */
    private static String fromHour(int hour, boolean es, boolean h24) {
        String text = hourText(hour, es, h24);
        return es ? ((h24 ? hour == 1 : hour % 12 == 1) ? "la " : "las ") + text : text;
    }

    /** "3 PM" ("3 p. m.", or "15:00"). */
    private static String hourText(int hour, boolean es, boolean h24) {
        if (h24) return String.format(Locale.US, "%02d:00", hour);
        return (hour % 12 == 0 ? 12 : hour % 12) + " " + Lang.ampm(es, hour < 12);
    }

    private static String temp(double c, boolean f) {
        return f ? Math.round(c * 9 / 5 + 32) + "°" : Math.round(c) + "°";
    }

    /** Spanish for {@link #describe(int)} (notification text; widgets use the values-es resources). */
    private static String describeEs(int code) {
        switch (code) {
            case 0: return "Despejado";
            case 1: return "Mayormente despejado";
            case 2: return "Parcialmente nublado";
            case 3: return "Nublado";
            case 45: return "Niebla";
            case 48: return "Niebla helada";
            case 51: return "Llovizna ligera";
            case 53: return "Llovizna";
            case 55: return "Llovizna intensa";
            case 56: return "Llovizna helada";
            case 57: return "Llovizna helada intensa";
            case 61: return "Lluvia ligera";
            case 63: return "Lluvia";
            case 65: return "Lluvia fuerte";
            case 66: return "Lluvia helada";
            case 67: return "Lluvia helada fuerte";
            case 71: return "Nieve ligera";
            case 73: return "Nieve";
            case 75: return "Nieve fuerte";
            case 77: return "Granos de nieve";
            case 80: return "Chubascos ligeros";
            case 81: return "Chubascos";
            case 82: return "Chubascos violentos";
            case 85: return "Chubascos de nieve";
            case 86: return "Chubascos de nieve fuertes";
            case 95: return "Tormentas eléctricas";
            case 96: return "Tormentas eléctricas con granizo";
            case 99: return "Tormentas eléctricas severas con granizo";
            default: return "Condiciones variables";
        }
    }

    /** Words for a WMO weather code (matches lib/weather/wmo.ts). */
    private static String describe(int code) {
        switch (code) {
            case 0: return "Clear";
            case 1: return "Mostly clear";
            case 2: return "Partly cloudy";
            case 3: return "Overcast";
            case 45: return "Fog";
            case 48: return "Freezing fog";
            case 51: return "Light drizzle";
            case 53: return "Drizzle";
            case 55: return "Heavy drizzle";
            case 56: return "Freezing drizzle";
            case 57: return "Heavy freezing drizzle";
            case 61: return "Light rain";
            case 63: return "Rain";
            case 65: return "Heavy rain";
            case 66: return "Freezing rain";
            case 67: return "Heavy freezing rain";
            case 71: return "Light snow";
            case 73: return "Snow";
            case 75: return "Heavy snow";
            case 77: return "Snow grains";
            case 80: return "Light showers";
            case 81: return "Showers";
            case 82: return "Violent showers";
            case 85: return "Snow showers";
            case 86: return "Heavy snow showers";
            case 95: return "Thunderstorms";
            case 96: return "Thunderstorms with hail";
            case 99: return "Severe thunderstorms with hail";
            default: return "Mixed conditions";
        }
    }
}
