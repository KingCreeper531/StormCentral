package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Reads a message of the weather service with every field as the rest of the app expects it. What is missing, empty or of
 * another kind comes from whatever else in the message says the same: a warning is told about with what's left.
 *
 * <p>The page does the same ({@code readable} in src/lib/alerts.ts, which says more about it), and
 * src/lib/alerting/reader-checks.json holds both to the same answers (AlertReaderTest): change them together. Nothing of
 * Android in here, so that test runs without a phone.
 */
final class AlertReader {

    /** Every name there is, the most serious first (HAZARD_COLORS and baseRank in alerts.ts; alert-reader.test.ts holds the two together). */
    static final String[] NAMES = {
            "Tornado Warning", "Tsunami Warning", "Extreme Wind Warning", "Hurricane Warning", "Typhoon Warning", "Storm Surge Warning", "Flash Flood Warning",
            "Severe Thunderstorm Warning", "Snow Squall Warning", "Blizzard Warning", "Tornado Watch", "Severe Thunderstorm Watch",
            "Special Marine Warning", "Dust Storm Warning", "Ice Storm Warning", "Winter Storm Warning", "Extreme Heat Warning",
            "Excessive Heat Warning", "Flood Warning", "High Wind Warning", "Red Flag Warning", "Shelter In Place Warning", "Evacuation Immediate",
            "Civil Danger Warning", "Nuclear Power Plant Warning", "Radiological Hazard Warning", "Hazardous Materials Warning", "Fire Warning",
            "Law Enforcement Warning", "Lake Effect Snow Warning", "Blowing Dust Warning", "Tropical Storm Warning",
            "Avalanche Warning", "Earthquake Warning", "Volcano Warning", "Ashfall Warning", "Coastal Flood Warning", "Lakeshore Flood Warning",
            "High Surf Warning", "Extreme Cold Warning", "Wind Chill Warning", "Freeze Warning", "Hard Freeze Warning", "Local Area Emergency",
            "Child Abduction Emergency", "Mesoscale Discussion", "Mesoscale Precipitation Discussion", "Tsunami Watch", "Flash Flood Watch",
            "Storm Surge Watch", "Hurricane Watch", "Typhoon Watch", "Tropical Storm Watch", "Winter Storm Watch", "Avalanche Watch", "Flood Watch",
            "Coastal Flood Watch", "Lakeshore Flood Watch", "High Wind Watch", "Extreme Heat Watch", "Excessive Heat Watch", "Extreme Cold Watch",
            "Wind Chill Watch", "Freeze Watch", "Hard Freeze Watch", "Fire Weather Watch", "Special Weather Statement", "Tsunami Advisory",
            "Ashfall Advisory", "Winter Weather Advisory", "Avalanche Advisory", "Cold Weather Advisory", "Wind Chill Advisory", "Heat Advisory",
            "Flood Advisory", "Coastal Flood Advisory", "Lakeshore Flood Advisory", "High Surf Advisory", "Dense Fog Advisory",
            "Dense Smoke Advisory", "Dust Advisory", "Blowing Dust Advisory", "Lake Wind Advisory", "Wind Advisory", "Frost Advisory",
            "Freezing Fog Advisory", "Extreme Fire Danger", "Air Quality Alert", "Air Stagnation Advisory", "Flash Flood Statement",
            "Severe Weather Statement", "Civil Emergency Message", "Flood Statement", "Hurricane Local Statement", "Typhoon Local Statement",
            "Tropical Cyclone Local Statement", "Rip Current Statement", "Beach Hazards Statement", "911 Telephone Outage",
            "Coastal Flood Statement", "Lakeshore Flood Statement", "Hazardous Weather Outlook", "Hydrologic Outlook", "Short Term Forecast",
            "Blue Alert", "Administrative Message", "Test", "Hurricane Force Wind Warning", "Heavy Freezing Spray Warning", "Storm Warning",
            "Gale Warning", "Hurricane Force Wind Watch", "Storm Watch", "Heavy Freezing Spray Watch", "Small Craft Advisory", "Brisk Wind Advisory",
            "Hazardous Seas Warning", "Freezing Spray Advisory", "Low Water Advisory", "Gale Watch", "Hazardous Seas Watch",
            "Marine Weather Statement"
    };

    /** Storms' kinds, and the watches and long dangers that count most, by the weather service's code and by that of weather radios. */
    static final String CODES = "TOW,TOR:Tornado Warning;TOA:Tornado Watch;SVW,SVR:Severe Thunderstorm Warning;SVA:Severe Thunderstorm Watch;FFW:Flash Flood Warning;FAW,FLW:Flood Warning;EWW:Extreme Wind Warning;SQW:Snow Squall Warning;MAW,SMW:Special Marine Warning;DSW:Dust Storm Warning;HUW:Hurricane Warning;TYW:Typhoon Warning;SSW:Storm Surge Warning;TSW:Tsunami Warning;SPS:Special Weather Statement";

    private static final Map<String, Integer> KNOWN = new HashMap<>();
    private static final Map<String, String> CODED = new HashMap<>();

    static {
        for (int i = 0; i < NAMES.length; i++) KNOWN.put(squashed(NAMES[i]), i);
        for (String kind : CODES.split(";")) for (String code : kind.split(":")[0].split(",")) CODED.put(code, kind.split(":")[1]);
    }

    /** Not one of danger, whatever else its name says ("PRACTICE/DEMO WARNING"). */
    private static final Pattern PRACTICE = Pattern.compile("\\b(?:tests?|practice|demo|exercise|drill)\\b", Pattern.CASE_INSENSITIVE);
    /** Warnings at sea (MARINE_EVENTS in alerts.ts). */
    private static final Pattern AT_SEA = Pattern.compile("(?:Gale|Storm|Hurricane Force Wind|Hazardous Seas|Heavy Freezing Spray) Warning");
    private static final Pattern DANGER = Pattern.compile("warning|emergency", Pattern.CASE_INSENSITIVE);
    /** Not a real one: only a question that can't leave them out brings these. */
    private static final Pattern NOT_ACTUAL = Pattern.compile("test|exercise|draft|system", Pattern.CASE_INSENSITIVE);
    private static final Pattern ZONED = Pattern.compile(".*T.*(?:Z|[+-]\\d\\d:?\\d\\d)", Pattern.CASE_INSENSITIVE);
    private static final Pattern LINE_KIND = Pattern.compile("^/[A-Z]\\.[A-Z]{3}\\.[A-Z]{4}\\.([A-Z]{2})\\.([A-Z])\\.");
    private static final Pattern LINE_TIMES = Pattern.compile("\\.(\\d{6}T\\d{4}Z)-(\\d{6}T\\d{4}Z)");
    private static final Pattern LINE_OVER = Pattern.compile("^/[A-Z]\\.(?:CAN|EXP|UPG)\\.");
    private static final Pattern HEADLINE = Pattern.compile("^(?:the )?(.+?) (?:issued|remains|has been|is|was)\\b", Pattern.CASE_INSENSITIVE);
    private static final Pattern CANCELLED = Pattern.compile("\\bhas been cancell?ed\\b", Pattern.CASE_INSENSITIVE);

    private AlertReader() {}

    private static String squashed(String name) {
        return name.toLowerCase(Locale.US).replaceAll("[^a-z0-9]", "");
    }

    /** A warning or an emergency by a name nobody here knows ("Dam Break Emergency"): one to act on. Too red is the better mistake. */
    static boolean unknownDanger(String event) {
        return DANGER.matcher(event).find() && !PRACTICE.matcher(event).find() && !KNOWN.containsKey(squashed(event));
    }

    /** Words, or "" for anything else. */
    private static String text(Object v) {
        return v instanceof String ? (String) v : "";
    }

    /** A list of words; one word alone counts as a list of one. */
    private static List<String> texts(Object v) {
        List<String> out = new ArrayList<>();
        if (v instanceof String) out.add((String) v);
        if (v instanceof JSONArray) for (int i = 0; i < ((JSONArray) v).length(); i++) if (((JSONArray) v).opt(i) instanceof String) out.add((String) ((JSONArray) v).opt(i));
        return out;
    }

    private static JSONObject fields(Object v) {
        return v instanceof JSONObject ? (JSONObject) v : new JSONObject();
    }

    /** A time that says its zone, or "". */
    private static String zoned(Object v) {
        String s = text(v);
        return ZONED.matcher(s).matches() && IsoTime.parse(s) != IsoTime.NONE ? s : "";
    }

    private static String first(String... of) {
        for (String s : of) if (!s.isEmpty()) return s;
        return "";
    }

    /** A time of the event line, always in UTC ("261223T2015Z"); "" for "000000T0000Z", which is none. */
    private static String lineTime(String line, int which) {
        Matcher m = LINE_TIMES.matcher(line);
        if (!m.find() || m.group(which).startsWith("000000")) return "";
        String t = m.group(which);
        return zoned("20" + t.substring(0, 2) + "-" + t.substring(2, 4) + "-" + t.substring(4, 6) + "T" + t.substring(7, 9) + ":" + t.substring(9, 11) + ":00Z");
    }

    /** The place in {@link #NAMES} of the most serious name in these words, or {@code best} when that is more serious. */
    private static int named(String words, int best) {
        String letters = squashed(words);
        List<String> within = new ArrayList<>();
        for (String name : KNOWN.keySet()) if (!name.equals("test") && letters.contains(name)) within.add(name);
        for (String name : within) {
            boolean part = false;
            // "Winter Storm Warning" has "Storm Warning" in it, which is one at sea.
            for (String longer : within) part |= !longer.equals(name) && longer.contains(name);
            if (!part) best = Math.min(best, KNOWN.get(name));
        }
        return best;
    }

    /** The name it goes by here, or "". One that isn't on the list: the most serious kind that its words, its codes or its headline name, or else as sent. */
    private static String event(JSONObject p, JSONObject params, String line) {
        String sent = text(p.opt("event")).trim();
        Integer known = KNOWN.get(squashed(sent));
        if (known != null) return NAMES[known];
        if (PRACTICE.matcher(sent).find()) return sent;
        List<String> codes = new ArrayList<>();
        JSONObject coded = fields(p.opt("eventCode"));
        for (Iterator<String> it = coded.keys(); it.hasNext(); ) codes.addAll(texts(coded.opt(it.next())));
        Matcher kind = LINE_KIND.matcher(line);
        if (kind.find()) codes.add(kind.group(1) + kind.group(2));
        int best = NAMES.length;
        for (String code : codes) if (CODED.containsKey(code)) best = Math.min(best, KNOWN.get(squashed(CODED.get(code))));
        Matcher says = HEADLINE.matcher(text(p.opt("headline")).trim());
        String headline = says.find() ? says.group(1).trim() : "";
        best = named(sent, best);
        best = named(headline, best);
        List<String> own = texts(params.opt("NWSheadline"));
        if (sent.isEmpty() && !own.isEmpty()) best = named(own.get(0), best);
        String name = best < NAMES.length ? NAMES[best] : "";
        // "Flood Watch, now a Warning": the watch in it isn't all it says. Nor is "Thunderstorm Warning" the "Storm Warning" at sea.
        if (unknownDanger(sent) && ((!name.endsWith("Warning") && !name.endsWith("Emergency")) || AT_SEA.matcher(name).matches())) return sent;
        return first(name, sent, headline);
    }

    /** Its outline, or null for one that can't be drawn: of several areas, those that can. */
    private static JSONObject outline(Object v) throws JSONException {
        JSONObject g = fields(v);
        if ("Polygon".equals(g.opt("type"))) return drawn(g.opt("coordinates")) ? g : null;
        if (!"MultiPolygon".equals(g.opt("type")) || !(g.opt("coordinates") instanceof JSONArray)) return null;
        JSONArray all = g.getJSONArray("coordinates");
        JSONArray good = new JSONArray();
        for (int i = 0; i < all.length(); i++) if (drawn(all.opt(i))) good.put(all.opt(i));
        return good.length() == 0 ? null : new JSONObject().put("type", "MultiPolygon").put("coordinates", good);
    }

    private static boolean drawn(Object rings) {
        if (!(rings instanceof JSONArray) || ((JSONArray) rings).length() == 0) return false;
        for (int i = 0; i < ((JSONArray) rings).length(); i++) {
            JSONArray ring = ((JSONArray) rings).optJSONArray(i);
            if (ring == null || ring.length() < 4) return false;
            for (int k = 0; k < ring.length(); k++) {
                JSONArray at = ring.optJSONArray(k);
                if (at == null || !(at.opt(0) instanceof Number) || !(at.opt(1) instanceof Number)) return false;
            }
        }
        return true;
    }

    private static String lastPart(Object v) {
        String s = text(v);
        return s.substring(s.lastIndexOf('/') + 1);
    }

    /** A test or a draft, which our usual question leaves out. */
    static boolean notActual(Object feature) {
        return NOT_ACTUAL.matcher(text(fields(fields(feature).opt("properties")).opt("status"))).matches();
    }

    /** A message's properties, with its outline as {@link NightRules#AREA}; null when nothing says what it is. */
    static JSONObject read(Object feature) throws JSONException {
        JSONObject raw = fields(feature);
        JSONObject p = fields(raw.opt("properties"));
        // Canada's come from our server, whole, with names of their own and fields the weather service's don't have.
        if (CanadaText.is(p)) return p;
        JSONObject more = fields(p.opt("parameters"));
        JSONObject params = new JSONObject();
        for (Iterator<String> it = more.keys(); it.hasNext(); ) {
            String key = it.next();
            params.put(key, new JSONArray(texts(more.opt(key))));
        }
        String line = WarningRules.eventLine(new JSONObject().put("parameters", params));
        String event = event(p, params, line);
        if (event.isEmpty()) return null;

        JSONArray references = new JSONArray();
        String updates = "";
        JSONArray refs = p.optJSONArray("references");
        for (int i = 0; refs != null && i < refs.length(); i++) {
            JSONObject ref = fields(refs.opt(i));
            String at = zoned(ref.opt("sent"));
            references.put(new JSONObject().put("identifier", text(ref.opt("identifier"))).put("sent", at));
            if (!at.isEmpty() && (updates.isEmpty() || IsoTime.parse(at) > IsoTime.parse(updates))) updates = at;
        }
        String sent = first(zoned(p.opt("sent")), zoned(p.opt("effective")), lineTime(line, 1), updates);
        List<String> ending = texts(params.opt("eventEndingTime"));
        String ends = first(zoned(p.opt("ends")), zoned(ending.isEmpty() ? "" : ending.get(0)), lineTime(line, 2));
        // An end that is there and can't be read: the time the message runs out isn't it, and nothing says that it's over.
        boolean endless = ends.isEmpty() && !p.isNull("ends") && !"".equals(p.opt("ends"));
        String type = text(p.opt("messageType"));
        String headline = text(p.opt("headline"));
        boolean cancels = type.isEmpty() ? LINE_OVER.matcher(line).find() || CANCELLED.matcher(headline).find() : type.toLowerCase(Locale.US).startsWith("cancel");

        if (StatementHeadline.isStatement(event)) {
            List<String> own = texts(params.opt("NWSheadline"));
            String about = own.isEmpty() ? "" : StatementHeadline.of(own.get(0), text(p.opt("description")), text(p.opt("areaDesc")));
            if (!about.isEmpty()) headline = about;
        }

        JSONObject out = new JSONObject();
        out.put("id", first(text(p.opt("id")), lastPart(raw.opt("id")), lastPart(p.opt("@id")), event + "-" + sent + "-" + first(line, text(p.opt("areaDesc")))));
        out.put("event", event).put("sent", sent).put("onset", zoned(p.opt("onset"))).put("severity", text(p.opt("severity"))).put("ends", ends);
        out.put("expires", endless ? "" : first(zoned(p.opt("expires")), ends));
        out.put("messageType", cancels ? "Cancel" : type).put("headline", headline).put("areaDesc", text(p.opt("areaDesc")));
        out.put("description", text(p.opt("description"))).put("references", references).put("parameters", params);
        JSONObject area = outline(raw.opt("geometry"));
        if (area != null) out.put(NightRules.AREA, area);
        return out;
    }
}
