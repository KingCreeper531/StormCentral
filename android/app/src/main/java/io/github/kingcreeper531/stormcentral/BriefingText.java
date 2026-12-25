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
        String what = !es ? t.what : "snow".equals(t.what) ? "nieve" : "freezing rain".equals(t.what) ? "lluvia helada" : "rain or snow".equals(t.what) ? "lluvia o nieve"
                : "rain or freezing rain".equals(t.what) ? "lluvia o lluvia helada" : "snow or freezing rain".equals(t.what) ? "nieve o lluvia helada"
                : "rain, snow or freezing rain".equals(t.what) ? "lluvia, nieve o lluvia helada" : "lluvia";
        boolean unsaid = warned && pop >= 0 && pop < t.some;
        if (t.code >= 0 && !unsaid) s.append(course(t, es ? describeEs(t.code) : describe(t.code), es, h24)).append(". ");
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

    /** One thing that falls, and the clock hour it begins at. */
    private static final class Part {
        final String kind;
        final int hour;
        final boolean heavy;

        Part(String kind, int hour, boolean heavy) {
            this.kind = kind;
            this.hour = hour;
            this.heavy = heavy;
        }

        boolean danger() {
            return heavy || "ice".equals(kind) || "storm".equals(kind);
        }
    }

    /** "Rain, then snow from 9 AM, heavy from 6 PM", or the day's own {@code name}: dayWords in lib/weather/day-rain.ts, word for word. */
    private static String course(StoredForecast.Today t, String name, boolean es, boolean h24) {
        int n = t.runs.length;
        // What's over isn't told any more: the day has the sky's code then.
        if (t.code < 51 || n == 0) return name;
        List<String> kinds = new ArrayList<>();
        for (String kind : t.runs) if (!kinds.contains(kind)) kinds.add(kind);
        String own = t.code >= 95 ? "storm" : "freezing rain".equals(StoredForecast.falls(t.code, 0)) ? "ice" : "rain";
        boolean more = !"rain".equals(own) && !kinds.contains(own);
        if (n < 2 && t.runHeavy[0] < 0 && (!more || "rain".equals(t.runs[0]))) return name;
        String text;
        if (n <= 3 && kinds.size() == n) {
            text = heavier(title(name(t.runs[0], t.runHeavy[0] == t.runHours[0], es)), t, 0, es, h24);
            for (int i = 1; i < n; i++) {
                Part p = new Part(t.runs[i], t.runHours[i], t.runHeavy[i] == t.runHours[i]);
                text = heavier(from(Lang.pick(es, "{first}, then {then} from {time}", "{first}, luego {then} desde {time}"), text, p, es, h24), t, i, es, h24);
            }
        } else {
            // Rain and snow in turn: both, once. Ice, thunder and heavy snow with the time they begin, light snow before it by itself.
            List<Part> parts = new ArrayList<>();
            for (int i = 0; i < n; i++) {
                boolean later = t.runHeavy[i] >= 0 && t.runHeavy[i] != t.runHours[i];
                if (later) parts.add(new Part(t.runs[i], t.runHours[i], false));
                parts.add(new Part(t.runs[i], later ? t.runHeavy[i] : t.runHours[i], t.runHeavy[i] >= 0));
            }
            List<Part> plain = new ArrayList<>();
            List<Part> danger = new ArrayList<>();
            for (int i = 1; i < parts.size(); i++) {
                Part p = parts.get(i);
                boolean told = false;
                for (Part q : parts.subList(0, i)) told |= q.kind.equals(p.kind) && (q.heavy || !p.heavy);
                if (!told) (p.danger() ? danger : plain).add(p);
            }
            text = title(name(parts.get(0).kind, parts.get(0).heavy, es));
            for (int k = 0; k < plain.size(); k++) {
                text = Lang.fill(k < plain.size() - 1 ? "{first}, {then}" : Lang.pick(es, "{first} and {then}", "{first} y {then}"), "first", text, "then", name(plain.get(k).kind, false, es));
            }
            for (Part p : danger) text = from(Lang.pick(es, "{first}, {then} from {time}", "{first}, {then} desde {time}"), text, p, es, h24);
        }
        return more ? Lang.fill(Lang.pick(es, "{first}, {then} possible", "{first}, con posibilidad de {then}"), "first", text, "then", name(own, false, es)) : text;
    }

    private static String heavier(String text, StoredForecast.Today t, int i, boolean es, boolean h24) {
        if (t.runHeavy[i] < 0 || t.runHeavy[i] == t.runHours[i]) return text;
        return Lang.fill(Lang.pick(es, "{first}, heavy from {time}", "{first}, fuerte desde {time}"), "first", text, "time", fromHour(t.runHeavy[i], es, h24));
    }

    private static String from(String words, String first, Part p, boolean es, boolean h24) {
        return Lang.fill(words, "first", first, "then", name(p.kind, p.heavy, es), "time", fromHour(p.hour, es, h24));
    }

    private static String name(String kind, boolean heavy, boolean es) {
        switch (kind) {
            case "snow": return heavy ? (es ? "nieve fuerte" : "heavy snow") : es ? "nieve" : "snow";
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
            case 68: return "Lluvia y nieve";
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
            case 68: return "Rain and snow";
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
