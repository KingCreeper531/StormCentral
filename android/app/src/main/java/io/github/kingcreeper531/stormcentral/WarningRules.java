package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collection;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Which warnings are news: each is told about once per place, and again only when it gets more dangerous.
 *
 * <p>The page has the same rules in src/lib/alerting/told.ts, which says more about them, and
 * src/lib/alerting/warning-checks.json holds both to the same answers (WarningRulesTest): change them together.
 * Nothing of Android in here, so that test runs without a phone.
 */
final class WarningRules {

    private static final long HOUR = 3_600_000L;
    /** Kept this long past the last end known: the message that extends a warning can be missed or late. */
    private static final long KEEP_MS = 48 * HOUR;

    /** Cancelled, run out or replaced by another warning, or not a real one ("/T.…"). */
    private static final Pattern OVER = Pattern.compile("^/(?:[TE]|[A-Z]\\.(?:CAN|EXP|UPG))\\.");
    /** What it does ("NEW", "EXT"…) and the event: office, kind and number. */
    private static final Pattern EVENT = Pattern.compile("^/O\\.([A-Z]{3})\\.([A-Z]{4}\\.[A-Z]{2}\\.[A-Z]\\.(?!0000)\\d{4})\\.");

    private WarningRules() {}

    /** A warning to tell about, and what to note once it's been told. */
    static final class News {
        final JSONObject props;
        final String id;
        /** The event, or the message where it has no number. Without the place. */
        final String event;
        final String place;
        final long ends;
        final int level;

        News(JSONObject props, String id, String event, String place, long ends, int level) {
            this.props = props;
            this.id = id;
            this.event = event;
            this.place = place;
            this.ends = ends;
            this.level = level;
        }
    }

    /** NWS event → the muteable category the settings use (mirrors alertCategory in lib/alerting/engine.ts). */
    static String category(String event) {
        String e = event.toLowerCase(Locale.US);
        if (e.contains("tornado")) return "tornado";
        if (e.matches(".*(hurricane|tropical|typhoon|storm surge).*")) return "tropical";
        if (e.contains("severe thunderstorm")) return "severe";
        if (e.contains("flood")) return "flood";
        if (e.matches(".*(fire|red flag).*")) return "fire";
        if (e.matches(".*(winter|blizzard|ice storm|snow|sleet|freez|frost|wind chill|cold).*")) return "winter";
        if (e.contains("heat")) return "heat";
        if (e.matches(".*(wind|gale|dust storm).*")) return "wind";
        return "other";
    }

    /** The first value of a CAP parameter, or "". */
    private static String param(JSONObject props, String key) {
        JSONObject params = props.optJSONObject("parameters");
        JSONArray v = params == null ? null : params.optJSONArray(key);
        return v == null ? "" : v.optString(0, "");
    }

    private static String str(JSONObject o, String key) {
        return o == null || o.isNull(key) ? "" : o.optString(key, "");
    }

    /** The text in capitals on one line: it's sent in lines of 69 letters, which can split any of the words looked for. */
    static String text(JSONObject props) {
        return str(props, "description").toUpperCase(Locale.US).replaceAll("\\s+", " ");
    }

    static boolean tornadoEmergency(JSONObject props) {
        return "CATASTROPHIC".equals(param(props, "tornadoDamageThreat")) || text(props).contains("TORNADO EMERGENCY");
    }

    static boolean floodEmergency(JSONObject props) {
        return "CATASTROPHIC".equals(param(props, "flashFloodDamageThreat")) || text(props).contains("FLASH FLOOD EMERGENCY");
    }

    /** 0 none, 1 tornado observed or a considerable thunderstorm, 2 PDS or destructive or considerable, 3 tornado or flash flood emergency. */
    static int dangerLevel(JSONObject props) {
        if (tornadoEmergency(props) || floodEmergency(props)) return 3;
        String storm = param(props, "thunderstormDamageThreat");
        if ("CONSIDERABLE".equals(param(props, "tornadoDamageThreat")) || "CONSIDERABLE".equals(param(props, "flashFloodDamageThreat"))
                || "DESTRUCTIVE".equals(storm) || text(props).contains("PARTICULARLY DANGEROUS SITUATION")) return 2;
        return "CONSIDERABLE".equals(storm) || "OBSERVED".equals(param(props, "tornadoDetection")) ? 1 : 0;
    }

    /** Whether the settings ask for this kind: warnings, emergencies and evacuation orders, or everything ("all"), without the muted groups. */
    static boolean wanted(JSONObject props, JSONObject settings) {
        String event = str(props, "event");
        boolean all = "all".equals(settings.optString("level", "warnings"));
        if (!all && !event.matches("(?i).*(warning|emergency|evacuation).*") && !tornadoEmergency(props) && !floodEmergency(props)) return false;
        JSONObject categories = settings.optJSONObject("categories");
        return categories == null || categories.optBoolean(category(event), true);
    }

    /** When it ends (else when its message does), or {@link IsoTime#NONE}. */
    static long endOf(JSONObject props) {
        String ends = str(props, "ends");
        return IsoTime.parse(ends.isEmpty() ? str(props, "expires") : ends);
    }

    /** The event line of a message (VTEC, "/O.EXT.KTAE.FF.W.0062.…/"): of several, the first still going. */
    private static String eventLine(JSONObject props) {
        JSONObject params = props.optJSONObject("parameters");
        JSONArray lines = params == null ? null : params.optJSONArray("VTEC");
        for (int i = 0; lines != null && i < lines.length(); i++) if (!OVER.matcher(lines.optString(i)).find()) return lines.optString(i);
        return param(props, "VTEC");
    }

    /** A real one, in effect: not a test, ended, cancelled or replaced by another warning. */
    static boolean inEffect(JSONObject props, long now) {
        String event = str(props, "event");
        long end = endOf(props);
        return !event.isEmpty() && !event.toLowerCase(Locale.US).contains("test message") && !"Cancel".equalsIgnoreCase(str(props, "messageType"))
                && (end == IsoTime.NONE || end > now) && !OVER.matcher(eventLine(props)).find();
    }

    /**
     * The alerts at a place that are news. For one told about before, its end and danger are brought up to date in
     * {@code told} and {@code levels} whatever comes of it. The news itself is noted with {@link #remember}, once it
     * has been shown.
     */
    static Collection<News> newsFor(JSONObject told, JSONObject levels, List<JSONObject> alerts, String place, long now) throws JSONException {
        Map<String, News> news = new LinkedHashMap<>();
        for (JSONObject props : alerts) {
            if (!inEffect(props, now)) continue;
            long ends = endOf(props);
            if (ends == IsoTime.NONE) ends = now + 6 * HOUR;
            String id = str(props, "id").isEmpty() ? str(props, "event") + "-" + str(props, "sent") : str(props, "id");
            long sent = IsoTime.parse(str(props, "sent"));

            List<String> names = new ArrayList<>();
            long first = sent;
            JSONArray refs = props.optJSONArray("references");
            for (int i = 0; refs != null && i < refs.length(); i++) {
                JSONObject ref = refs.optJSONObject(i);
                if (!str(ref, "identifier").isEmpty()) names.add(str(ref, "identifier"));
                long at = IsoTime.parse(str(ref, "sent"));
                if (at != IsoTime.NONE) first = Math.min(first, at);
            }
            String event = id;
            Matcher m = EVENT.matcher(eventLine(props));
            if (m.find()) {
                // Numbers start over every year. In January, one still going since last year has last year's.
                Calendar began = Calendar.getInstance(TimeZone.getTimeZone("UTC"), Locale.US);
                began.setTimeInMillis(first);
                String before = (began.get(Calendar.YEAR) - 1) + "." + m.group(2);
                event = began.get(Calendar.YEAR) + "." + m.group(2);
                if (!"NEW".equals(m.group(1)) && !told.has(event + "@" + place) && told.optLong(before + "@" + place, 0) >= sent) event = before;
            }
            names.add(id);
            names.add(event);

            int was = -1;
            for (String name : names) {
                String key = name + "@" + place;
                if (!told.has(key)) continue;
                was = Math.max(was, levels.optInt(key, 0));
                ends = Math.max(ends, told.optLong(key, 0));
            }
            News item = new News(props, id, event, place, ends, dangerLevel(props));
            if (was >= 0) remember(told, levels, new News(props, id, event, place, ends, was));
            if (item.level <= was) continue;
            // Two messages of one event can be out at once: the more dangerous, then the newer.
            News other = news.get(event);
            if (other == null || item.level > other.level || (item.level == other.level && sent > IsoTime.parse(str(other.props, "sent")))) news.put(event, item);
        }
        return news.values();
    }

    /** Notes that this was told. Its earlier end and danger give way to these. */
    static void remember(JSONObject told, JSONObject levels, News n) throws JSONException {
        for (String name : new String[] {n.event, n.id}) {
            told.put(name + "@" + n.place, n.ends);
            levels.put(name + "@" + n.place, n.level);
        }
    }

    /** Drops what ended long enough ago. */
    static void forget(JSONObject told, JSONObject levels, long now) {
        List<String> gone = new ArrayList<>();
        for (Iterator<String> it = told.keys(); it.hasNext(); ) {
            String key = it.next();
            if (told.optLong(key, 0) + KEEP_MS < now) gone.add(key);
        }
        for (String key : gone) told.remove(key);
        gone.clear();
        for (Iterator<String> it = levels.keys(); it.hasNext(); ) {
            String key = it.next();
            if (!told.has(key)) gone.add(key);
        }
        for (String key : gone) levels.remove(key);
    }
}
