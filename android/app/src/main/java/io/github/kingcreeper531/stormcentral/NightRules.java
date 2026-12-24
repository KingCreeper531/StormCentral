package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * When the alarm for tornado warnings rings, what for, and what it says ({@link NightAlarm} does the ringing).
 *
 * <p>Only a warning that is told anyway can ring: {@link WarningRules} decides what is news. Of those it's the tornado
 * and extreme wind warnings and the flash flood emergencies whose outline has the place in it.
 *
 * <p>What it rings for is a list of these: {@code event}, {@code place} (as in {@link WarningRules.News}), {@code name}
 * of the place, {@code called} (the kind, in English), {@code kind}, {@code flood} (a flash flood warning there too),
 * {@code says}, {@code ends} (epoch ms by the phone's clock, or none), {@code until} (as the NWS writes it) and
 * {@code at} (when it began to ring for this one).
 *
 * <p>Nothing of Android in here, so NightRulesTest runs without a phone.
 */
final class NightRules {

    /** It rings no longer than this. Whoever hasn't reacted by then doesn't hear it, or isn't there. */
    static final long RINGS_MS = 5 * 60_000L;
    static final long TEST_RINGS_MS = 60_000L;

    /** Whether the place is in the outline of a warning: noted with its properties where they're read. */
    static final String INSIDE = "storm-central:inside";

    /** A flash flood warning among what was told about ({@link WarningRules}). */
    private static final Pattern FLASH_FLOOD = Pattern.compile("^\\d+\\.\\w{4}\\.FF\\.W\\.\\d+@.*", Pattern.DOTALL);

    private NightRules() {}

    /** Whether a point is in a GeoJSON shape. Without a shape there's no telling. */
    static boolean inside(JSONObject geometry, double lat, double lon) {
        try {
            return geometry != null && PushMessage.within(PushMessage.outline(geometry), lat, lon);
        } catch (JSONException e) {
            return false;
        }
    }

    /** What to do about a warning it rings for: "tornado", "wind" or "flood". "" for one it doesn't ring for. */
    static String kind(JSONObject props) {
        String danger = WarningRules.danger(props);
        if (danger.equals("tornado")) return danger;
        if ("Extreme Wind Warning".equals(WarningRules.str(props, "event"))) return "wind";
        return danger.equals("flood") && WarningRules.floodEmergency(props) ? danger : "";
    }

    static boolean rings(JSONObject props) {
        return props.optBoolean(INSIDE, false) && !kind(props).isEmpty();
    }

    /** Whether a flash flood warning was told about at a place that still goes on: nobody should be sent to a basement then. */
    static boolean floodTold(JSONObject told, String place, long now) {
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (key.endsWith("@" + place) && FLASH_FLOOD.matcher(key).matches() && told.optLong(key, 0) > now) return true;
        }
        return false;
    }

    /** Whether one of these is a flash flood warning that's on. */
    static boolean flood(Collection<JSONObject> alerts, long now) {
        for (JSONObject props : alerts) if (WarningRules.danger(props).equals("flood") && WarningRules.inEffect(props, now)) return true;
        return false;
    }

    /**
     * {@code now}: by the clock the warning's times are judged by, which can be the server's. {@code at}: by the phone's.
     */
    static JSONObject item(WarningRules.News n, String placeName, boolean flood, boolean es, long now, long at) throws JSONException {
        long ends = WarningRules.endOf(n.props);
        JSONObject item = new JSONObject()
                .put("event", n.event)
                .put("place", n.place)
                .put("name", placeName)
                .put("called", WarningText.event(n.props))
                .put("kind", kind(n.props))
                .put("flood", flood || "flood".equals(kind(n.props)))
                .put("says", WarningText.says(n.props, es))
                .put("until", WarningRules.endText(n.props))
                .put("at", at);
        return ends == IsoTime.NONE ? item : item.put("ends", ends - now + at);
    }

    /** What it rings for once these are added: one that's in already is replaced, one that's over is dropped. */
    static JSONArray add(JSONArray ringing, List<JSONObject> more, long at) throws JSONException {
        JSONArray out = new JSONArray();
        for (JSONObject item : list(ringing)) {
            boolean again = false;
            for (JSONObject m : more) again |= same(m, item);
            if (!again && on(item, at)) out.put(item);
        }
        for (JSONObject m : more) out.put(m);
        return out;
    }

    /**
     * What it still rings for after a check of a place. {@code since}: what there is to say now about the warnings told
     * about there ({@link WarningRules#sinceTold}). {@code changed}: when the NWS's list last did, by the phone's clock: one
     * from before a warning began to ring says nothing about it, as one of the NWS's servers can be behind the others.
     */
    static JSONArray left(JSONArray ringing, String place, List<WarningRules.News> since, boolean flood, boolean es, long now, long at, long changed) throws JSONException {
        JSONArray out = new JSONArray();
        for (JSONObject item : list(ringing)) {
            if (!on(item, at)) continue;
            WarningRules.News news = null;
            for (WarningRules.News n : since) if (n.place.equals(place) && place.equals(item.optString("place")) && n.event.equals(item.optString("event"))) news = n;
            if (news == null || item.optLong("at") >= changed) {
                out.put(item);
            } else if (news.props != null && rings(news.props)) {
                JSONObject next = item(news, item.optString("name"), flood, es, now, at).put("at", item.optLong("at"));
                // The same end comes out a little different with every check.
                if (next.has("ends") && item.has("ends") && Math.abs(next.optLong("ends") - item.optLong("ends")) < 60_000) next.put("ends", item.optLong("ends"));
                out.put(next);
            }
        }
        return out;
    }

    /** When it stops at the latest. {@code since}: when it began to ring. */
    static long until(JSONArray ringing, long since) {
        long last = 0;
        for (JSONObject item : list(ringing)) last = Math.max(last, item.optLong("ends", Long.MAX_VALUE));
        return Math.min(since + RINGS_MS, last);
    }

    /** Those that aren't over by now. */
    static JSONArray on(JSONArray ringing, long at) {
        JSONArray out = new JSONArray();
        for (JSONObject item : list(ringing)) if (on(item, at)) out.put(item);
        return out;
    }

    private static boolean on(JSONObject item, long at) {
        return item.optLong("ends", Long.MAX_VALUE) > at;
    }

    private static boolean same(JSONObject a, JSONObject b) {
        return a.optString("event").equals(b.optString("event")) && a.optString("place").equals(b.optString("place"));
    }

    static List<JSONObject> list(JSONArray items) {
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < items.length(); i++) if (items.optJSONObject(i) != null) out.add(items.optJSONObject(i));
        return out;
    }

    // ---- What it says ---------------------------------------------------------

    /** A place on the alarm's screen: its warnings, and one line on what to do there. */
    static final class Part {
        final String place;
        final List<String> warnings = new ArrayList<>();
        /** For each: until when, and what makes it worse than others. */
        final List<String> details = new ArrayList<>();
        String advice = "";

        Part(String place) {
            this.place = place;
        }
    }

    static List<Part> parts(JSONArray ringing, long at, boolean es, boolean h24) {
        List<Part> out = new ArrayList<>();
        Set<String> places = new LinkedHashSet<>();
        for (JSONObject item : list(ringing)) places.add(item.optString("place"));
        for (String place : places) {
            Part part = null;
            Set<String> kinds = new LinkedHashSet<>();
            boolean flood = false;
            for (JSONObject item : list(ringing)) {
                if (!place.equals(item.optString("place"))) continue;
                if (part == null) part = new Part(item.optString("name"));
                part.warnings.add(named(item.optString("called"), es));
                String detail = (until(item, at, es, h24) + " " + item.optString("says")).trim();
                part.details.add(detail);
                kinds.add(item.optString("kind"));
                flood |= item.optBoolean("flood");
            }
            if (part == null) continue;
            part.advice = advice(kinds, flood, es);
            out.add(part);
        }
        return out;
    }

    /** Those there are ({@link #kind}), as in {@link Lang}, which needs a phone. */
    private static String named(String called, boolean es) {
        if (!es) return called;
        switch (called) {
            case "Tornado Emergency":
                return "Emergencia de tornado";
            case "Extreme Wind Warning":
                return "Aviso de vientos extremos";
            case "Flash Flood Emergency":
                return "Emergencia de inundación repentina";
            default:
                return "Aviso de tornado";
        }
    }

    /** "Until 3:45 AM." by the place's own clock, or "". */
    private static String until(JSONObject item, long at, boolean es, boolean h24) {
        long ends = IsoTime.parse(item.optString("until"));
        if (ends == IsoTime.NONE) return "";
        TimeZone zone = IsoTime.zone(item.optString("until"));
        String time = WarningText.until(ends, at, zone == null ? TimeZone.getDefault() : zone, es, h24);
        // Spanish clock times already end in a period.
        return (es ? "Hasta " : "Until ") + time + (time.endsWith(".") ? "" : ".");
    }

    /** The app's own advice (src/lib/warning-advice.ts), which src/lib/native/night-alarm.test.ts compares it with. */
    static String advice(Set<String> kinds, boolean flood, boolean es) {
        if (flood && (kinds.contains("tornado") || kinds.contains("wind"))) {
            return es
                    ? "Refúgiate en un cuarto interior del piso más bajo que siga seco, no en un sótano que pueda inundarse."
                    : "Shelter in an inside room on the lowest floor that stays dry, not in a basement that can flood.";
        }
        if (kinds.contains("tornado")) {
            return es
                    ? "Ve a un sótano o a un cuarto interior en el piso más bajo de un edificio sólido. Aléjate de las ventanas."
                    : "Go to a basement or an inside room on the lowest floor of a sturdy building. Stay away from windows.";
        }
        if (kinds.contains("wind")) {
            return es
                    ? "Refúgiate de inmediato en la parte interior de un edificio bien construido. Aléjate de las ventanas."
                    : "Take shelter right away in the inside part of a well-built building. Stay away from windows.";
        }
        return es
                ? "Si estás donde puede acumularse el agua, ve de inmediato a un terreno alto. Nunca camines ni conduzcas por agua de inundación."
                : "If you are where water can collect, move to high ground right away. Never walk or drive through flood water.";
    }

    /** "Tornado Warning: Home", and for several "Tornado Warning, Flash Flood Emergency: Home, Cabin". */
    static String title(List<Part> parts) {
        Set<String> warnings = new LinkedHashSet<>();
        Set<String> places = new LinkedHashSet<>();
        for (Part p : parts) {
            warnings.addAll(p.warnings);
            places.add(p.place);
        }
        return join(warnings, ", ") + ": " + join(places, ", ");
    }

    /** For one warning: until when, and what to do. For several, each with its name and place first. */
    static String text(List<Part> parts) {
        List<String> lines = new ArrayList<>();
        boolean one = parts.size() == 1 && parts.get(0).warnings.size() == 1;
        for (Part p : parts) {
            for (int i = 0; i < p.warnings.size(); i++) lines.add((one ? "" : p.warnings.get(i) + ", " + p.place + ": ") + p.details.get(i));
            lines.add(p.advice);
        }
        return join(lines, one ? " " : "\n").trim();
    }

    private static String join(Collection<String> words, String between) {
        StringBuilder s = new StringBuilder();
        for (String word : words) s.append(s.length() > 0 ? between : "").append(word);
        return s.toString();
    }

    /** The name of its switch, and of its channel in Android's settings: the same words, to find it again. */
    static String name(boolean es) {
        return es ? "Despiértame con los avisos de tornado" : "Wake me for tornado warnings";
    }

    static String testTitle(boolean es) {
        return es ? "PRUEBA, no es un aviso" : "TEST, not a warning";
    }

    static String testText(boolean es) {
        return es ? "Tú iniciaste esta prueba. Así suena la alarma." : "You started this test. This is how the alarm sounds.";
    }

    static String awake(boolean es) {
        // Not "Estoy despierto", which only fits men.
        return es ? "Ya desperté" : "I'm awake";
    }

    static String open(boolean es) {
        return es ? "Abrir Storm Central" : "Open Storm Central";
    }

    static String close(boolean es) {
        return es ? "Cerrar" : "Close";
    }

    /**
     * Said once it's quiet, for the ones nobody stopped: "time" or "ended". Never that all is well: another warning can be
     * on, or the same one next door.
     */
    static String stopped(String why, boolean test, boolean es) {
        if ("time".equals(why)) {
            return test ? (es ? "La prueba se detuvo sola después de un minuto." : "The test stopped by itself after a minute.")
                    : (es ? "La alarma se detuvo sola. El aviso puede seguir vigente." : "The alarm stopped by itself. The warning can still be on.");
        }
        if ("ended".equals(why)) {
            return es
                    ? "La alarma se detuvo: este aviso terminó o ya no abarca tu lugar. Revisa en Storm Central si hay otros."
                    : "The alarm stopped: this warning has ended or no longer covers your place. Check Storm Central for others.";
        }
        return "";
    }

    /** The volume is too low to count on. {@code least}: the lowest Android allows, which on most phones isn't 0. */
    static String volume(int volume, int least, int most) {
        if (volume <= least) return "volume";
        return volume * 2 < most ? "volumeLow" : "";
    }
}
