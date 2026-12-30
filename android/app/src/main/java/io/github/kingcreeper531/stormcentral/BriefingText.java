package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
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
        List<JSONObject> grave = new ArrayList<>();
        JSONObject plain = early(t, s + (pop >= t.some ? what : ""), es, grave);
        // The dangers first: closed, a notification shows some forty letters.
        if (!grave.isEmpty()) s.insert(0, begins(t, grave, es, h24) + " ");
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
        } else if (!unsaid && grave.isEmpty() && plain == null) {
            // Under 5 % "none" is fair, as on the page (NO_CHANCE in lib/day-chance.ts).
            s.append(Lang.fill(pop < 5 && !t.wet ? Lang.pick(es, "No {what} expected.", "No se espera {what}.") : Lang.pick(es, "Little chance of {what}.", "Poca probabilidad de {what}."), "what", what)).append(" ");
        }
        if (plain != null) s.append(begins(t, Collections.singletonList(plain), es, h24)).append(" ");
        double gust = t.gustKmh;
        if (!Double.isNaN(gust) && gust >= 40) s.append(Lang.fill(Lang.pick(es, "Gusts to {wind}.", "Ráfagas de hasta {wind}."), "wind", Units.wind(gust, wind))).append(" ");
        double uv = t.uv;
        if (!Double.isNaN(uv) && uv >= 6) {
            s.append(Lang.fill(uv >= 8 ? Lang.pick(es, "UV {uv} (very high).", "UV {uv} (muy alto).") : Lang.pick(es, "UV {uv} (high).", "UV {uv} (alto)."), "uv", Math.round(uv))).append(" ");
        }
        // A Spanish hour ends in a dot of its own.
        return s.toString().trim().replace(". m..", ". m.");
    }

    private static boolean isGrave(String what) {
        return "freezing rain".equals(what) || "heavy snow".equals(what) || "thunderstorms".equals(what);
    }

    /** What begins before 9 AM and is named: its dangers go into {@code grave}, the rain or snow before them is returned (earlyNamed in lib/alerting/early-morning.ts, by the cases of early-morning.json). */
    private static JSONObject early(StoredForecast.Today t, String said, boolean es, List<JSONObject> grave) {
        JSONObject plain = null;
        for (int i = 0; t.hour >= 12 && t.early != null && i < t.early.length(); i++) {
            JSONObject x = t.early.optJSONObject(i);
            String what = x == null ? "" : x.optString("what");
            int p = x == null ? 0 : x.optInt("p");
            if (isGrave(what)) {
                if (p >= (t.hour < 18 ? 50 : t.some) && !one(said).contains(one(earlyName(what, es)))) grave.add(x);
            } else if (plain == null && grave.isEmpty() && t.hour >= 17 && p >= 50) plain = x;
        }
        return plain;
    }

    /** Today's word may be "Thunderstorm", the night's is "thunderstorms". */
    private static String one(String text) {
        return text.toLowerCase(Locale.ROOT).replaceAll("s\\b", "");
    }

    private static String earlyName(String what, boolean es) {
        if (!es) return what;
        switch (what) {
            case "freezing rain": return "lluvia helada";
            case "heavy snow": return "nieve fuerte";
            case "thunderstorms": return "tormentas eléctricas";
            case "rain or snow": return "lluvia o nieve";
            case "snow": return "nieve";
            default: return "lluvia";
        }
    }

    private static String begins(StoredForecast.Today t, List<JSONObject> list, boolean es, boolean h24) {
        StringBuilder s = new StringBuilder();
        for (JSONObject x : list) {
            String what = x.optString("what");
            // Before 6 PM the hour has its day, once.
            String day = t.hour < 18 && s.length() == 0 ? (es ? " del " + Rivers.DIAS[t.tomorrow] : " " + Rivers.DAYS[t.tomorrow]) : "";
            String words = x.optBoolean("sure") ? Lang.pick(es, "{what} from {time}", "{what} desde {time}")
                    : x.optInt("p") >= 50 ? Lang.pick(es, "{p}% chance of {what} from {time}", "{p}% de probabilidad de {what} desde {time}")
                    : Lang.pick(es, "{what} possible from {time}", "thunderstorms".equals(what) ? "posibles {what} desde {time}" : "posible {what} desde {time}");
            s.append(s.length() == 0 ? "" : ", ").append(Lang.fill(words, "p", x.optInt("p"), "what", earlyName(what, es), "time", fromHour(x.optInt("hour"), es, h24) + day));
        }
        return title(s.toString()) + ".";
    }

    /** One thing that falls, and the clock hours it begins at and its worst does ({@code -1}: heavy snow, heavy freezing rain and hail never). */
    private static final class Part {
        final String kind;
        final int hour;
        final int heavy;
        final boolean faint;
        final boolean maybe;
        final boolean later;

        Part(String kind, int hour, int heavy, boolean faint, boolean maybe, boolean later) {
            this.kind = kind;
            this.hour = hour;
            this.heavy = heavy;
            this.faint = faint;
            this.maybe = maybe;
            this.later = later;
        }

        static Part of(StoredForecast.Today t, int i) {
            return new Part(t.runs[i], t.runHours[i], t.runHeavy[i], t.runFaint[i], t.runMaybe[i], t.runLater[i]);
        }

        /** Ice and thunder always, the others when heavy. */
        boolean danger() {
            return heavy >= 0 || "ice".equals(kind) || "storm".equals(kind);
        }

        /** What a notification can tell after the danger: also what's only "a chance of". */
        boolean mild() {
            return !danger() || faint;
        }

        boolean worst() {
            return heavy == hour;
        }

        /** Its worst comes after its beginning. */
        boolean heavier() {
            return !faint && heavy >= 0 && heavy != hour;
        }

        Part[] split() {
            return new Part[] {new Part(kind, hour, -1, false, maybe, later), new Part(kind, heavy, heavy, false, maybe, true)};
        }

        String name(boolean es) {
            if (faint) return es ? "posibilidad de nieve fuerte" : "a chance of heavy snow";
            String name = named(es);
            return !maybe ? name : !es ? name + " possible" : ("storm".equals(kind) ? "posibles " : "posible ") + name;
        }

        private String named(boolean es) {
            switch (kind) {
                case "snow": return worst() ? (es ? "nieve fuerte" : "heavy snow") : es ? "nieve" : "snow";
                case "ice": return worst() ? (es ? "lluvia helada fuerte" : "heavy freezing rain") : es ? "lluvia helada" : "freezing rain";
                case "storm": return worst() ? (es ? "tormentas eléctricas con granizo" : "thunderstorms with hail") : es ? "tormentas eléctricas" : "thunderstorms";
                case "mix": return es ? "lluvia y nieve" : "rain and snow";
                default: return es ? "lluvia" : "rain";
            }
        }
    }

    /** What's told in order: up to three things, each once. */
    private static boolean inOrder(List<Part> runs) {
        List<String> kinds = new ArrayList<>();
        for (Part r : runs) {
            if (kinds.contains(r.kind)) return false;
            kinds.add(r.kind);
        }
        return runs.size() <= 3;
    }

    /**
     * "Rain, then snow from 9 AM, heavy from 6 PM", or the day's own {@code name}; what's dangerous first, in a sentence of its
     * own: "Freezing rain from noon, heavy snow from 4 PM. Rain from 8 AM." noticeWords in lib/weather/day-rain.ts, word for word.
     */
    private static String course(StoredForecast.Today t, String name, boolean es, boolean h24) {
        // What's over isn't told any more: the day has the sky's code then.
        if (t.code < 51 || t.runs.length == 0) return name;
        List<Part> runs = new ArrayList<>();
        for (int i = 0; i < t.runs.length; i++) runs.add(Part.of(t, i));
        String own = t.code >= 95 ? "storm" : "freezing rain".equals(StoredForecast.falls(t.code, 0)) ? "ice" : "rain";
        boolean more = !"rain".equals(own);
        int mild = -1;
        int danger = -1;
        for (int i = 0; i < runs.size(); i++) {
            Part r = runs.get(i);
            if (r.kind.equals(own)) more = false;
            if (!r.mild()) danger = i;
            else if (mild < 0) mild = i;
        }
        Part one = runs.get(0);
        String text;
        if (mild >= 0 && danger >= 0 && !(inOrder(runs) && danger < mild)) text = dangerFirst(runs, more, es, h24);
        else if (runs.size() < 2 && !one.maybe && (one.heavy < 0 || (one.worst() && !"snow".equals(one.kind))) && (!more || "rain".equals(one.kind))) return name;
        else text = inTurn(runs, es, h24);
        return more ? Lang.fill(Lang.pick(es, "{first}, {then} possible", "{first}, con posibilidad de {then}"), "first", text, "then", new Part(own, 0, -1, false, false, false).name(es)) : text;
    }

    private static String dangerFirst(List<Part> runs, boolean more, boolean es, boolean h24) {
        List<Part> dangers = new ArrayList<>();
        List<Part> rest = new ArrayList<>();
        // What's mild before the first danger, and whether anything is after it.
        boolean before = false;
        boolean after = false;
        for (Part run : runs) {
            for (Part p : "snow".equals(run.kind) && run.heavier() ? run.split() : new Part[] {run}) {
                if (!p.mild()) {
                    if (isNews(p, dangers)) dangers.add(p);
                    continue;
                }
                if (dangers.isEmpty()) before = true;
                else after = true;
                Part last = rest.isEmpty() ? null : rest.get(rest.size() - 1);
                if (last == null || !last.kind.equals(p.kind) || last.faint != p.faint) rest.add(p);
            }
        }
        Part first = dangers.get(0);
        String text = heavier(before ? since(title(first.name(es)), first, es, h24) : begins(title(first.name(es)), first, es, h24), first, es, h24);
        for (Part p : dangers.subList(1, dangers.size())) text = heavier(from(Lang.pick(es, "{first}, {then} from {time}", "{first}, {then} desde {time}"), text, p, es, h24), p, es, h24);
        // Rain that falls already, or soon, and only before it.
        boolean only = !more && before && !after && rest.size() == 1 && !rest.get(0).later;
        return text + ". " + (only ? Lang.fill(Lang.pick(es, "Before that, {what}", "Antes, {what}"), "what", rest.get(0).name(es)) : inTurn(rest, es, h24));
    }

    /** Not told already by one of those before it: its worst is news. */
    private static boolean isNews(Part p, List<Part> before) {
        for (Part q : before) if (q.kind.equals(p.kind) && q.faint == p.faint && (q.heavy >= 0 || p.heavy < 0)) return false;
        return true;
    }

    /** What comes after what, all of it. */
    private static String inTurn(List<Part> runs, boolean es, boolean h24) {
        Part one = runs.get(0);
        if (inOrder(runs)) {
            String text = heavier(begins(title(one.name(es)), one, es, h24), one, es, h24);
            for (Part p : runs.subList(1, runs.size())) {
                text = heavier(from(Lang.pick(es, "{first}, then {then} from {time}", "{first}, luego {then} desde {time}"), text, p, es, h24), p, es, h24);
            }
            return text;
        }
        // Rain and snow in turn: both, once. Ice, thunder and heavy snow with the time they begin, what's lighter before them by itself.
        List<Part> each = new ArrayList<>();
        for (Part run : runs) {
            Part[] parts = "mix".equals(run.kind) ? new Part[] {new Part("rain", run.hour, -1, false, false, run.later), new Part("snow", run.hour, -1, false, false, run.later)}
                    : run.heavier() ? run.split() : new Part[] {run};
            for (Part p : parts) if (isNews(p, each)) each.add(p);
        }
        // What's only "a chance of" doesn't stand before what is likely.
        Part lead = each.get(0);
        for (Part p : each) {
            if (!p.faint) {
                lead = p;
                break;
            }
        }
        List<Part> plain = new ArrayList<>();
        List<Part> danger = new ArrayList<>();
        for (Part p : each) if (p != lead) (p.danger() ? danger : plain).add(p);
        String text = title(lead.name(es));
        for (int k = 0; k < plain.size(); k++) {
            text = Lang.fill(k < plain.size() - 1 ? "{first}, {then}" : Lang.pick(es, "{first} and {then}", "{first} y {then}"), "first", text, "then", plain.get(k).name(es));
        }
        text = begins(text, lead, es, h24);
        for (Part p : danger) text = from(Lang.pick(es, "{first}, {then} from {time}", "{first}, {then} desde {time}"), text, p, es, h24);
        return text;
    }

    private static String since(String text, Part p, boolean es, boolean h24) {
        return Lang.fill(Lang.pick(es, "{first} from {time}", "{first} desde {time}"), "first", text, "time", fromHour(p.hour, es, h24));
    }

    /** The first has its time too when it begins later than soon. */
    private static String begins(String text, Part first, boolean es, boolean h24) {
        return first.later ? since(text, first, es, h24) : text;
    }

    private static String heavier(String text, Part p, boolean es, boolean h24) {
        if (!p.heavier()) return text;
        String words = "storm".equals(p.kind) ? Lang.pick(es, "{first}, with hail from {time}", "{first}, con granizo desde {time}") : Lang.pick(es, "{first}, heavy from {time}", "{first}, fuerte desde {time}");
        return Lang.fill(words, "first", text, "time", fromHour(p.heavy, es, h24));
    }

    private static String from(String words, String first, Part p, boolean es, boolean h24) {
        return Lang.fill(words, "first", first, "then", p.name(es), "time", fromHour(p.hour, es, h24));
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
            case StoredForecast.MOSTLY_CLOUDY: return "Mayormente nublado";
            case 36: return "Nieve arrastrada por el viento";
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
            case StoredForecast.MOSTLY_CLOUDY: return "Mostly cloudy";
            case 36: return "Drifting snow";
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
