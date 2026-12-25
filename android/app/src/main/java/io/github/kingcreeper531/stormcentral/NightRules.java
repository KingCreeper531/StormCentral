package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * When the alarm for tornado warnings rings, what for, and what it says ({@link NightAlarm} does the ringing).
 *
 * <p>Only a warning that is told anyway can ring: {@link WarningRules} decides what is news. Of those it's the tornado
 * and extreme wind warnings and the flash flood emergencies whose outline has a saved place in it. Not the place that's
 * only selected in the app: people look up storms elsewhere all the time.
 *
 * <p>What it rings for is a list of these: {@code event}, {@code place} (as in {@link WarningRules.News}), {@code name}
 * of the place, {@code called} (the kind, in English), {@code kind}, {@code flood} (a flash flood warning there too, or
 * nobody knows), {@code says}, {@code sent} and {@code until} (as the NWS writes them), {@code ends} (none without an end),
 * {@code at} (when it began to ring for this one) and {@code missing} ({@link #left}). The last three go by the time since
 * the phone started, which nobody sets forward or back.
 *
 * <p>Nothing of Android in here, so NightRulesTest runs without a phone.
 */
final class NightRules {

    /** It rings no longer than this. Whoever hasn't reacted by then doesn't hear it, or isn't there. */
    static final long RINGS_MS = 5 * 60_000L;
    static final long TEST_RINGS_MS = 60_000L;

    /** The outline of a warning (GeoJSON), noted with its properties where they're read. One that goes by zones has none. */
    static final String AREA = "storm-central:area";
    /** It came without that: it's for the place's county, and nobody knows more. */
    private static final String BARE = "storm-central:bare";

    /** The place that's selected in the app, among the settings' places (CURRENT_PLACE_ID in src/lib/alerting/types.ts). */
    private static final String SELECTED = "current";
    /** The level of a warning that doesn't ring for a place. */
    private static final double NONE = -1;
    /** What was noted about a warning is kept this long past its end, as in {@link WarningRules}. */
    private static final long KEEP_MS = 48 * 3_600_000L;
    /** Since when the list lacks what it rings for: the time of the first one that did, like {@code at}. */
    private static final String MISSING = "missing";
    private static final long GAP_MS = 60_000L;

    /**
     * How the NWS announces an emergency: "...FLASH FLOOD EMERGENCY FOR ROSWELL..." or "This is a FLASH FLOOD EMERGENCY for",
     * or in the middle of a sentence: "At 605 PM EDT, FLASH FLOOD EMERGENCY FOR SOUTH SHORE AREA." (Charleston, September 27, 2024, without the tag).
     * Not every text with the words does: "a Flash Flood Emergency may be issued", or "remains in effect for" another county.
     */
    private static final String ANNOUNCED = "\\bTHIS IS AN? %1$s EMERGENCY\\b|(?:^\\W*|\\.\\.\\. ?|[.,*] )%1$s EMERGENCY FOR\\b(?![^.]*\\bCANCEL)";
    private static final Pattern TORNADO_EMERGENCY = Pattern.compile(String.format(ANNOUNCED, "TORNADO"));
    private static final Pattern FLOOD_EMERGENCY = Pattern.compile(String.format(ANNOUNCED, "FLASH FLOOD"));

    private NightRules() {}

    // ---- Which warnings, and where ----------------------------------------------

    /** Whether a point is in a GeoJSON shape. Without a shape there's no telling. */
    static boolean inside(JSONObject geometry, double lat, double lon) {
        try {
            return geometry != null && PushMessage.within(PushMessage.outline(geometry), lat, lon);
        } catch (JSONException e) {
            return false;
        }
    }

    /**
     * Gives a warning that rings and came without its outline, which it always has, a small square around the place it's
     * listed for, so that it rings there, and says why ({@link #BARE}). Nothing for any other.
     */
    static void placeAt(JSONObject props, double lat, double lon) throws JSONException {
        if (kind(props).isEmpty()) return;
        JSONArray ring = new JSONArray();
        for (int[] at : new int[][] {{-1, -1}, {1, -1}, {1, 1}, {-1, 1}, {-1, -1}}) ring.put(new JSONArray().put(lon + at[0] * 0.01).put(lat + at[1] * 0.01));
        props.put(AREA, new JSONObject().put("type", "Polygon").put("coordinates", new JSONArray().put(ring))).put(BARE, true);
    }

    /** By the NWS's tag for it, or announced in its text or headline: this warning's own emergency, not one it only mentions. */
    private static boolean emergency(JSONObject props, String tag, Pattern announced) {
        if (WarningRules.is(props, tag, "CATASTROPHIC")) return true;
        JSONObject more = props.optJSONObject("parameters");
        JSONArray headline = more == null ? null : more.optJSONArray("NWSheadline");
        return announced.matcher(WarningRules.text(props)).find() || (headline != null && announced.matcher(headline.optString(0, "").toUpperCase(Locale.US)).find());
    }

    /** What to do about a warning it rings for: "tornado", "wind" or "flood". "" for one it doesn't ring for. */
    static String kind(JSONObject props) {
        // Not for Canada's yet: ARCHITECTURE.md says what that waits for.
        if (CanadaText.is(props)) return "";
        String event = WarningRules.str(props, "event");
        if (event.matches(".*(Watch|Advisory|Discussion)$")) return "";
        if ("Tornado Warning".equals(event) || emergency(props, "tornadoDamageThreat", TORNADO_EMERGENCY)) return "tornado";
        if ("Extreme Wind Warning".equals(event)) return "wind";
        return emergency(props, "flashFloodDamageThreat", FLOOD_EMERGENCY) ? "flood" : "";
    }

    /** The name it goes by, in English. */
    private static String called(JSONObject props) {
        switch (kind(props)) {
            case "flood":
                return "Flash Flood Emergency";
            case "tornado":
                return emergency(props, "tornadoDamageThreat", TORNADO_EMERGENCY) ? "Tornado Emergency" : "Tornado Warning";
            default:
                return WarningRules.str(props, "event");
        }
    }

    /** How dangerous it is at a spot, as in {@link WarningRules#dangerLevel}, or {@link #NONE} where it doesn't ring. */
    static double level(JSONObject props, double lat, double lon) {
        String kind = kind(props);
        if (kind.isEmpty() || !inside(props.optJSONObject(AREA), lat, lon)) return NONE;
        if (called(props).endsWith("Emergency")) return 3;
        return WarningRules.dangerousSituation(props) ? 2 : WarningRules.is(props, "tornadoDetection", "OBSERVED") ? 1 : 0;
    }

    /** Whether one of these is a flash flood warning that's on: nobody should be sent to a basement then. */
    static boolean flood(Collection<JSONObject> alerts, long now) {
        for (JSONObject props : alerts) if (WarningRules.danger(props).equals("flood") && WarningRules.inEffect(props, now)) return true;
        return false;
    }

    /** The places it rings for, with their {@code id}, {@code name}, {@code lat} and {@code lon}: the saved ones. */
    static List<JSONObject> saved(JSONObject cfg) {
        List<JSONObject> out = new ArrayList<>();
        JSONArray places = cfg.optJSONArray("places");
        if (places != null) for (JSONObject p : list(places)) if (p.has("lat") && p.has("lon") && !WarningRules.str(p, "id").isEmpty() && !SELECTED.equals(p.optString("id"))) out.add(p);
        return out;
    }

    private static double level(JSONObject props, JSONObject place) {
        return level(props, place.optDouble("lat"), place.optDouble("lon"));
    }

    // ---- What to ring for ---------------------------------------------------------

    /**
     * What there is to ring for once a place's warnings are known: what's news there ({@code news}), and what has become
     * bad enough since it was told about, like a warning whose outline has grown over the place.
     *
     * <p>{@code known} is what this keeps between two calls: how bad a warning was at a place when it was last looked at
     * ("event@place"), and how bad and where one was that rang ("event"). So the alarm never comes twice for the same: the
     * other saved places in the outline are in it from the start, not when their own list arrives half a minute later.
     *
     * <p>{@code alerts}: those there. {@code flood}: a flash flood warning is on, or nobody knows. {@code now}: by
     * the clock the warnings' times are judged by, which can be the server's. {@code at}: the time since the phone started.
     */
    static List<JSONObject> due(JSONObject known, Collection<WarningRules.News> news, List<JSONObject> alerts, JSONObject told, String place, List<JSONObject> saved, boolean flood, boolean es, long now, long at) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        JSONObject here = byId(saved, place);
        if (here == null) return out;
        Map<String, JSONObject> events = new LinkedHashMap<>();
        for (JSONObject props : alerts) {
            if (!WarningRules.inEffect(props, now)) continue;
            // Known by its event's number, or without one by the message it updates.
            List<String> names = WarningRules.namesOf(props, told, place);
            String event = names.get(0);
            for (String name : names) if (known.has(name + "@" + place) && !known.has(event + "@" + place)) event = name;
            if (above(props, events.get(event), here)) events.put(event, props);
        }
        for (Map.Entry<String, JSONObject> e : events.entrySet()) {
            String event = e.getKey();
            JSONObject props = e.getValue();
            double level = level(props, here);
            boolean isNews = false;
            for (WarningRules.News n : news) isNews |= n.event.equals(event) || n.props == props;
            JSONObject rang = known.optJSONObject(event);
            double before = noted(known, event, place);
            // Told about while the alarm was off: only when it gets worse.
            if (Double.isNaN(before)) before = isNews ? NONE : level;
            // It has rung for this one, and the place was in its outline then.
            if (rang != null && rang.optDouble("level") >= level && inside(rang.optJSONObject("area"), here.optDouble("lat"), here.optDouble("lon"))) before = level;
            note(known, event, place, Math.max(before, level), props, now);
            if (level <= before) continue;
            known.put(event, new JSONObject().put("level", level).put("ends", endOf(props, now)).put("area", props.optJSONObject(AREA)));
            out.add(item(event, here, props, flood, es, now, at));
            for (JSONObject other : saved) {
                double there = level(props, other);
                if (other == here || there == NONE || noted(known, event, other.optString("id")) >= there) continue;
                note(known, event, other.optString("id"), there, props, now);
                out.add(item(event, other, props, flood, es, now, at));
            }
        }
        return out;
    }

    /** Of two messages about one warning the one that's worse at the place counts, then the newer. */
    private static boolean above(JSONObject props, JSONObject other, JSONObject place) {
        if (other == null) return true;
        int more = Double.compare(level(props, place), level(other, place));
        return more > 0 || (more == 0 && IsoTime.parse(WarningRules.str(props, "sent")) > IsoTime.parse(WarningRules.str(other, "sent")));
    }

    private static JSONObject byId(List<JSONObject> saved, String place) {
        for (JSONObject p : saved) if (place.equals(p.optString("id"))) return p;
        return null;
    }

    private static double noted(JSONObject known, String event, String place) {
        JSONObject is = known.optJSONObject(event + "@" + place);
        return is == null ? Double.NaN : is.optDouble("level");
    }

    private static void note(JSONObject known, String event, String place, double level, JSONObject props, long now) throws JSONException {
        known.put(event + "@" + place, new JSONObject().put("level", level).put("ends", endOf(props, now)));
    }

    private static long endOf(JSONObject props, long now) {
        long ends = WarningRules.endOf(props);
        return ends == IsoTime.NONE ? now : ends;
    }

    /** It wasn't heard to the end: the warning had left the list, or the phone restarted. Should it be there again, it rings again. */
    static void again(JSONObject known, JSONArray items, long now) throws JSONException {
        for (JSONObject item : list(items)) {
            known.remove(item.optString("event"));
            known.put(item.optString("event") + "@" + item.optString("place"), new JSONObject().put("level", NONE).put("ends", Math.max(now, IsoTime.parse(item.optString("until")))));
        }
    }

    /** Drops what ended long enough ago. */
    static void forget(JSONObject known, long now) {
        List<String> gone = new ArrayList<>();
        for (Iterator<String> it = known.keys(); it.hasNext(); ) {
            String key = it.next();
            JSONObject is = known.optJSONObject(key);
            if (is == null || is.optLong("ends", 0) + KEEP_MS < now) gone.add(key);
        }
        for (String key : gone) known.remove(key);
    }

    private static JSONObject item(String event, JSONObject place, JSONObject props, boolean flood, boolean es, long now, long at) throws JSONException {
        long ends = WarningRules.endOf(props);
        JSONObject item = new JSONObject()
                .put("event", event)
                .put("place", place.optString("id"))
                .put("name", place.optString("name"))
                .put("called", called(props))
                .put("kind", kind(props))
                .put("flood", flood || "flood".equals(kind(props)))
                .put("says", WarningText.says(props, es))
                .put("sent", WarningRules.str(props, "sent"))
                .put("until", WarningRules.endText(props))
                .put("at", at);
        if (props.optBoolean(BARE)) item.put("bare", true);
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
     * What it still rings for after a check of a place. It stops for a warning that a message ends by its name, or that is
     * past its end. One that the list lacks, or that no longer has the place in its outline, may only be between two
     * messages, as in {@link WarningRules#goneForGood}: that takes a second list, a minute newer than the first ({@link #MISSING}).
     *
     * <p>{@code all}: everything the NWS lists there. {@code changed}: when that list last did, like {@code at} by the time
     * since the phone started. One from before a warning began to ring says nothing about it, as one of the NWS's servers
     * can be behind the others.
     */
    static JSONArray left(JSONArray ringing, JSONObject place, List<JSONObject> all, JSONObject told, boolean es, long now, long at, long changed) throws JSONException {
        JSONArray out = new JSONArray();
        for (JSONObject item : list(ringing)) {
            if (!on(item, at)) continue;
            if (!item.optString("place").equals(place.optString("id"))) {
                out.put(item);
                continue;
            }
            boolean newer = item.optLong("at") < changed;
            long sent = IsoTime.parse(item.optString("sent"));
            JSONObject latest = null;
            boolean listed = false;
            boolean ended = false;
            for (JSONObject props : all) {
                if (!WarningRules.namesOf(props, told, item.optString("place")).contains(item.optString("event"))) continue;
                listed = true;
                if (WarningRules.isOver(props, now)) ended |= newer && IsoTime.parse(WarningRules.str(props, "sent")) >= sent;
                else if (WarningRules.inEffect(props, now) && above(props, latest, place)) latest = props;
            }
            if (latest == null && ended) continue;
            // That there's no flash flood warning too, only a newer list can say.
            boolean flood = flood(all, now) || (!newer && item.optBoolean("flood"));
            boolean older = latest != null && IsoTime.parse(WarningRules.str(latest, "sent")) < sent;
            if (latest != null && !older && level(latest, place) != NONE) {
                JSONObject next = item(item.optString("event"), place, latest, flood, es, now, at).put("at", item.optLong("at"));
                // The same end comes out a little different with every check.
                if (next.has("ends") && item.has("ends") && Math.abs(next.optLong("ends") - item.optLong("ends")) < 60_000) next.put("ends", item.optLong("ends"));
                out.put(next);
                continue;
            }
            if (older) {
                item.remove(MISSING);
            } else if (newer && (listed || WarningRules.LISTED_TO_THE_END.matcher(item.optString("event")).find())) {
                if (!item.has(MISSING)) item.put(MISSING, changed);
                else if (changed - item.optLong(MISSING) >= GAP_MS) continue;
            }
            // It goes on as it was.
            out.put(item.put("flood", flood || "flood".equals(item.optString("kind"))));
        }
        return out;
    }

    /** Whether both say the same to somebody. Not whether a list lacked one of them, which is no reason to ring anew. */
    static boolean alike(JSONArray a, JSONArray b) throws JSONException {
        return said(a).equals(said(b));
    }

    private static String said(JSONArray items) throws JSONException {
        JSONArray out = new JSONArray(items.toString());
        for (JSONObject item : list(out)) item.remove(MISSING);
        return out.toString();
    }

    /** Those of the first that aren't in the second any more. */
    static JSONArray gone(JSONArray before, JSONArray left) {
        JSONArray out = new JSONArray();
        for (JSONObject item : list(before)) {
            boolean still = false;
            for (JSONObject l : list(left)) still |= same(item, l);
            if (!still) out.put(item);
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

    /** One or more places with the same warnings, and one line on what to do there. */
    static final class Part {
        String place;
        /** The worst first. */
        final List<String> warnings = new ArrayList<>();
        /** For each: until when, and what makes it worse than others. */
        final List<String> details = new ArrayList<>();
        String advice = "";

        Part(String place) {
            this.place = place;
        }
    }

    /** {@code at}: the time of day. */
    static List<Part> parts(JSONArray ringing, long at, boolean es, boolean h24) {
        List<JSONObject> items = list(ringing);
        Collections.sort(items, (a, b) -> Integer.compare(rank(a), rank(b)));
        List<Part> out = new ArrayList<>();
        Set<String> places = new LinkedHashSet<>();
        for (JSONObject item : items) places.add(item.optString("place"));
        for (String place : places) {
            Part part = null;
            Set<String> kinds = new LinkedHashSet<>();
            boolean flood = false;
            for (JSONObject item : items) {
                if (!place.equals(item.optString("place"))) continue;
                if (part == null) part = new Part(item.optString("name"));
                part.warnings.add(named(item.optString("called"), es));
                String bare = !item.optBoolean("bare") ? "" : es ? "Para tu condado; no se indica la zona exacta." : "For your county; the exact area isn't given.";
                String detail = (until(item, at, es, h24) + " " + bare).trim();
                detail = (detail + " " + item.optString("says")).trim();
                part.details.add(detail);
                kinds.add(item.optString("kind"));
                flood |= item.optBoolean("flood");
            }
            if (part == null) continue;
            part.advice = advice(kinds, flood, es);
            Part like = null;
            for (Part p : out) if (p.warnings.equals(part.warnings) && p.details.equals(part.details) && p.advice.equals(part.advice)) like = p;
            if (like == null) out.add(part);
            else like.place += ", " + part.place;
        }
        return out;
    }

    /** The worst first. */
    private static int rank(JSONObject item) {
        return item.optString("called").equals("Tornado Emergency") ? 0 : Arrays.asList("tornado", "wind", "flood").indexOf(item.optString("kind")) + 1;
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
                return "Emergencia de inundaciones repentinas";
            default:
                return "Aviso de tornado";
        }
    }

    /** "Until 3:45 AM." by the place's own clock, or "". */
    private static String until(JSONObject item, long at, boolean es, boolean h24) {
        long ends = IsoTime.parse(item.optString("until"));
        if (ends == IsoTime.NONE) return "";
        TimeZone zone = IsoTime.zone(item.optString("until"));
        String time = WarningText.end(ends, at, at, zone == null ? TimeZone.getDefault() : zone, es, h24);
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

    /** "Tornado Warning: Home". Where the places have different ones, only the first, so that none is taken for another's: "Tornado Warning: Home (and 1 more)". */
    static String title(List<Part> parts, boolean es) {
        if (parts.isEmpty()) return "";
        int more = 0;
        for (Part p : parts.subList(1, parts.size())) more += p.warnings.size();
        return join(parts.get(0).warnings, ", ") + ": " + parts.get(0).place + (more == 0 ? "" : (es ? " (y " : " (and ") + more + (es ? " más)" : " more)"));
    }

    /** For one warning: until when, and what to do. For several, each with its name and place first, and what to do under the worst of a place. */
    static String text(List<Part> parts) {
        List<String> lines = new ArrayList<>();
        boolean one = parts.size() == 1 && parts.get(0).warnings.size() == 1;
        for (Part p : parts) {
            for (int i = 0; i < p.warnings.size(); i++) {
                lines.add((one ? "" : p.warnings.get(i) + ", " + p.place + ": ") + p.details.get(i));
                if (i == 0) lines.add(p.advice);
            }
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
     * Said once it's quiet, unless somebody pressed the button ("awake"): the warning is over ("ended"), or else its time
     * was up. Never that all is well: another warning can be on, or the same one next door.
     */
    static String stopped(String why, boolean test, boolean es) {
        if ("awake".equals(why)) return "";
        if ("ended".equals(why)) {
            return es
                    ? "La alarma se detuvo: este aviso terminó o ya no abarca tu lugar. Revisa en Storm Central si hay otros."
                    : "The alarm stopped: this warning has ended or no longer covers your place. Check Storm Central for others.";
        }
        return test ? (es ? "La prueba se detuvo sola después de un minuto." : "The test stopped by itself after a minute.")
                : (es ? "La alarma se detuvo sola. El aviso puede seguir vigente." : "The alarm stopped by itself. The warning can still be on.");
    }

    /** The volume is too low to count on. {@code least}: the lowest Android allows, which on most phones isn't 0. */
    static String volume(int volume, int least, int most) {
        if (volume <= least) return "volume";
        return volume * 2 < most ? "volumeLow" : "";
    }
}
