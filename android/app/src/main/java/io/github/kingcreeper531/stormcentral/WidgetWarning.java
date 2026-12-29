package io.github.kingcreeper531.stormcentral;

import org.json.JSONException;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import java.util.regex.Pattern;

/**
 * The warning on the widgets, from Android's own check and from a message of our server. The widgets' snapshot is written by
 * the page and by the background runner, which has its own quarter of an hour: a warning was told about by a notification and
 * the widget beside it said nothing for minutes. Only the grave ones are put there from here; the runner keeps to the same
 * order (widgetSnapshot in src/lib/alerting/widget.ts), and takes away what was cancelled.
 */
final class WidgetWarning {

    private static final long HOUR = 3_600_000L;
    /** As long is one shown that goes on until further notice (OPEN_SHOWN_MS there). */
    private static final long OPEN_SHOWN_MS = 24 * HOUR;

    /** BASE_RANK in src/lib/alerts.ts. */
    static final Map<String, Integer> RANKS = new HashMap<>();
    static {
        RANKS.put("Tornado Warning", 90);
        RANKS.put("Tsunami Warning", 88);
        RANKS.put("Extreme Wind Warning", 85);
        RANKS.put("Hurricane Warning", 80);
        RANKS.put("Typhoon Warning", 80);
        RANKS.put("Storm Surge Warning", 78);
        RANKS.put("Flash Flood Warning", 70);
        RANKS.put("Severe Thunderstorm Warning", 65);
        RANKS.put("Snow Squall Warning", 60);
        RANKS.put("Blizzard Warning", 58);
        RANKS.put("Tornado Watch", 55);
        RANKS.put("Severe Thunderstorm Watch", 50);
        RANKS.put("Special Marine Warning", 45);
        RANKS.put("Dust Storm Warning", 45);
        RANKS.put("Ice Storm Warning", 44);
        RANKS.put("Winter Storm Warning", 42);
        RANKS.put("Extreme Heat Warning", 40);
        RANKS.put("Excessive Heat Warning", 40);
        RANKS.put("Flood Warning", 38);
        RANKS.put("High Wind Warning", 36);
        RANKS.put("Red Flag Warning", 34);
        RANKS.put("Mesoscale Discussion", 30);
        RANKS.put("Mesoscale Precipitation Discussion", 26);
        RANKS.put("Special Weather Statement", 20);
    }
    /** CATEGORY_RANK there: what one without its own has by its kind. */
    private static final int WARNING = 32, DISCUSSION = 28, WATCH = 24, ADVISORY = 14, STATEMENT = 8, MARINE = 6;
    private static final Pattern AT_SEA = Pattern.compile("(?:Gale|Storm|Hurricane Force Wind|Hazardous Seas|Heavy Freezing Spray) (?:Warning|Watch)|(?:Small Craft|Brisk Wind|Freezing Spray|Low Water) Advisory|Marine Weather Statement");
    /** LATER there: the watches that count less than an advisory while they begin more than half a day from now. */
    private static final Pattern LATER = Pattern.compile("(?:Winter Storm|Avalanche|(?:Coastal |Lakeshore )?Flood|High Wind|(?:Extreme|Excessive) Heat|Extreme Cold|Wind Chill|(?:Hard )?Freeze|Fire Weather|Gale|Hazardous Seas|Heavy Freezing Spray) Watch");
    private static final long LATER_MS = 12 * HOUR;
    private static final Pattern FLASH_FLOOD = Pattern.compile("(?i)flash\\s+flood");
    /** By its rank an emergency's at least, or a tornado's that is there; no other warning's comes near. */
    private static final int WORST = 150;
    /** The weather service's severity of these is Extreme, of the other grave ones Severe: a message of our server doesn't say it. */
    private static final Pattern EXTREME = Pattern.compile("(?:Tornado|Extreme Wind|Hurricane|Typhoon|Storm Surge|Tsunami|Blizzard) Warning|Tornado Watch");

    private WidgetWarning() {}

    static boolean atSea(String event) {
        return AT_SEA.matcher(event).matches();
    }

    /** By the name alone: its own rank, or its kind's (baseRank and alertCategory in src/lib/alerts.ts). */
    static int base(String event) {
        Integer own = RANKS.get(event);
        if (own != null) return own;
        if (event.endsWith("Discussion")) return DISCUSSION;
        if (atSea(event)) return MARINE;
        if (event.endsWith("Warning") || event.endsWith("Emergency") || event.contains("Evacuation Immediate")) return WARNING;
        if (event.endsWith("Watch")) return WATCH;
        if (event.endsWith("Advisory") || event.contains("Air Quality Alert") || event.contains("Extreme Fire Danger")) return ADVISORY;
        return AlertReader.unknownDanger(event) ? WARNING : STATEMENT;
    }

    /**
     * How urgent it is, as one number: a tornado that is there, red, orange, the rest; then the rank (urgency in
     * src/lib/warning-advice.ts). By the rank alone a tornado watch stood above an order to leave. {@code now}: the right time.
     */
    static double urgency(JSONObject props, long now) {
        double rank = rank(props, now);
        String event = WarningRules.str(props, "event");
        if ((event.equals("Civil Emergency Message") || event.equals("Local Area Emergency")) && !WarningRules.leads(props)) return Math.max(rank, 35);
        if (WarningRules.onlyInWords(props)) return rank + 500;
        if (WarningRules.tsunami(props)) return rank + 2_000;
        // A tornado that is there has its thousand already: three with these two.
        return rank + (!WarningRules.leads(props) ? 0 : rank >= 1_000 || WarningRules.red(props) ? 2_000 : 1_000);
    }

    /** The rank of the lists (dangerRank in src/lib/warning-advice.ts), a thousand more for a tornado that is there. Canada's come with theirs, by their color. */
    static double rank(JSONObject props, long now) {
        if (CanadaText.is(props)) return props.optDouble("rank", 0);
        String event = WarningRules.str(props, "event"), severity = WarningRules.str(props, "severity");
        long onset = IsoTime.parse(WarningRules.str(props, "onset"));
        boolean later = LATER.matcher(event).matches() && onset != IsoTime.NONE && onset - now > LATER_MS && !FLASH_FLOOD.matcher(WarningRules.str(props, "description")).find();
        Integer base = RANKS.get(event);
        // Without an outline of its own it's for whole counties, and about no storm.
        boolean drawn = props.has(NightRules.AREA) && !props.optBoolean(NightRules.BARE);
        double rank = later ? (base(event) == MARINE ? MARINE : ADVISORY) - 0.5 : "Special Weather Statement".equals(event) && !drawn ? STATEMENT : CivilOrders.ordered(props) ? WARNING : base(event);
        if (severity.isEmpty() && base != null) severity = EXTREME.matcher(event).matches() ? "Extreme" : "Severe";
        // Most watches are "Severe".
        if (later) severity = "Minor";
        rank += "Extreme".equals(severity) ? 30 : "Severe".equals(severity) ? 20 : "Moderate".equals(severity) ? 10 : "Minor".equals(severity) ? 5 : 0;
        boolean emergency = WarningRules.tornadoEmergency(props), worse = WarningRules.dangerousSituation(props), seen = WarningRules.is(props, "tornadoDetection", "OBSERVED");
        if (emergency || WarningRules.floodEmergency(props)) rank += 60;
        else if (worse || WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE")) rank += 25;
        if (seen) rank += 10;
        int flood = WarningRules.floodLevel(props);
        rank += flood == 2 ? 28 : flood == 1 ? 2 : 0;
        // Also by a name of its own ("Tornado Emergency"), as warningKind on the page.
        boolean tornado = "tornado".equals(WarningRules.danger(props)) || (event.toLowerCase(Locale.US).contains("tornado") && (event.endsWith("Warning") || event.endsWith("Emergency")));
        return rank + (tornado && (emergency || worse || seen) ? 1_000 : 0);
    }

    /**
     * What the widget is to say of these, all that are listed for its place, in the snapshot's shape; null to leave it as it is:
     * the first is nothing grave, or Canada's are among them. {@code now}: the right time, {@code own} the phone's.
     */
    static JSONObject of(List<JSONObject> listed, boolean es, double lat, double lon, long now, long own) throws JSONException {
        JSONObject top = null;
        for (JSONObject props : listed) {
            // Canada's have a color in their name and an order of their own.
            if (CanadaText.is(props)) return null;
            if (WarningRules.inEffect(props, now) && (top == null || before(props, top, now))) top = props;
        }
        if (top == null || !WarningRules.leads(top)) return null;
        JSONObject alert = new JSONObject().put("event", Lang.event(es, WarningText.event(top)));
        String zone = PlaceClock.zoneAt(lat, lon);
        if (zone != null) alert.put("zone", zone);
        if (begins(top, now) > 0) alert.put("from", WarningRules.str(top, "onset"));
        boolean open = WarningRules.openEnded(top), vague = !open && WarningRules.endOf(top) == IsoTime.NONE;
        if (open || vague) alert.put("open", iso(now + OPEN_SHOWN_MS));
        else alert.put("until", WarningRules.endText(top));
        if (vague) alert.put("vague", true);
        alert.put("urgency", (int) urgency(top, now)).put("rank", (int) rank(top, now)).put("id", number(WarningRules.namesOf(top, new JSONObject(), "").get(0)));
        // With a phone's clock that is ahead, one in effect would be gone (WarningRules.widgetNow).
        return own - now > 60_000 ? alert.put("fast", own - now) : alert;
    }

    /** The warning's number without its year, which two of a widget's never differ by; the message's id where it has none. */
    static String number(String event) {
        return event.replaceFirst("^\\d{4}\\.(?=[A-Z]{4}\\.)", "");
    }

    /** Whether the widget still shows this one: {@code own}, the phone's clock. One without an end that can be read stays. */
    private static boolean shows(JSONObject alert, long own) {
        long end = IsoTime.parse(WarningRules.str(alert, alert.has("open") ? "open" : "until"));
        return end == IsoTime.NONE || end > WarningRules.widgetNow(alert, own);
    }

    /**
     * Whether the one on the widget gives way to the next. {@code alone}: a message told of that one, or a list has one that
     * can't be read, and neither says that the others are over, so a graver one stays until it's over. After a whole list only one stays that is newer than the list and as
     * grave: one of the weather service's servers can be behind the others (keepLastGood in engine.ts does the same).
     */
    static boolean givesWay(JSONObject shown, JSONObject next, boolean alone, long own) {
        if (shown == null || !shows(shown, own)) return true;
        // Without it, it's by an older page or runner: then by what both have.
        String by = !shown.isNull("urgency") && !next.isNull("urgency") ? "urgency" : "rank";
        int rank = next.optInt(by);
        if (!alone) return !(newer(shown, next.optLong("at", own), own) && shown.optInt(by, -1) >= rank);
        // The same one, lowered.
        if (shown.has("id") && shown.optString("id").equals(next.optString("id"))) return true;
        // From before the ranks were noted.
        if (!shown.has(by)) return rank >= WORST;
        if (rank != shown.optInt(by)) return rank > shown.optInt(by);
        return !next.has("from") || shown.has("from");
    }

    /** Whether Android put it there later than {@code at}. Of a time still to come, the clock was wrong then. */
    private static boolean newer(JSONObject alert, long at, long own) {
        long put = alert.optLong("at", Long.MIN_VALUE);
        return put > at && put <= own;
    }

    /** Whether both say the same on the widget: when it was put there, and until when it may stay, isn't seen. */
    static boolean looksLike(JSONObject a, JSONObject b) {
        for (String key : new String[] {"event", "zone", "from", "until", "vague"}) if (!a.optString(key).equals(b.optString(key))) return false;
        return a.has("open") == b.has("open");
    }

    /** The graver, then the one that has begun, then the newer: a thunderstorm warning often weighs what the tornado watch it's in does. */
    private static boolean before(JSONObject a, JSONObject b, long now) {
        int graver = Double.compare(urgency(a, now), urgency(b, now));
        if (graver != 0) return graver > 0;
        if (begins(a, now) != begins(b, now)) return begins(a, now) < begins(b, now);
        return IsoTime.parse(WarningRules.str(a, "sent")) > IsoTime.parse(WarningRules.str(b, "sent"));
    }

    private static String iso(long ms) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(ms));
    }

    /** When it's to begin; 0 when it has. */
    private static long begins(JSONObject props, long now) {
        long at = IsoTime.parse(WarningRules.str(props, "onset"));
        return at != IsoTime.NONE && at > now ? at : 0;
    }
}
