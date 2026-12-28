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

/**
 * The warning on the widgets, from Android's own check and from a message of our server. The widgets' snapshot is written by
 * the page and by the background runner, which has its own quarter of an hour: a warning was told about by a notification and
 * the widget beside it said nothing for minutes. Only the grave ones are put there from here; the runner keeps to the same
 * order (widgetSnapshot in src/lib/alerting/engine.ts), and takes away what was cancelled.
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
    /** Any other warning's: the most that one without its own can have. */
    private static final int OTHER = 32;

    private WidgetWarning() {}

    /** A tornado that is there comes before everything, then the rank (dangerRank in src/lib/warning-advice.ts). */
    static int rank(JSONObject props) {
        String event = WarningRules.str(props, "event"), severity = WarningRules.str(props, "severity");
        Integer base = RANKS.get(event);
        int rank = base == null ? OTHER : base;
        rank += "Extreme".equals(severity) ? 30 : "Severe".equals(severity) ? 20 : "Moderate".equals(severity) ? 10 : "Minor".equals(severity) ? 5 : 0;
        boolean emergency = WarningRules.tornadoEmergency(props), worse = WarningRules.dangerousSituation(props), seen = WarningRules.is(props, "tornadoDetection", "OBSERVED");
        if (emergency || WarningRules.floodEmergency(props)) rank += 60;
        else if (worse || WarningRules.is(props, "thunderstormDamageThreat", "DESTRUCTIVE")) rank += 25;
        if (seen) rank += 10;
        int flood = WarningRules.floodLevel(props);
        rank += flood == 2 ? 28 : flood == 1 ? 2 : 0;
        return rank + ("tornado".equals(WarningRules.danger(props)) && (emergency || worse || seen) ? 1_000 : 0);
    }

    /**
     * What the widget is to say of these, all that are listed for its place, in the snapshot's shape; null to leave it as it is:
     * nothing grave is on, or the first is one that only the page can rank. {@code now}: the right time, {@code own} the phone's.
     */
    static JSONObject of(List<JSONObject> listed, boolean es, double lat, double lon, long now, long own) throws JSONException {
        JSONObject top = null;
        for (JSONObject props : listed) {
            // Canada's have a color in their name and an order of their own.
            if (CanadaText.is(props)) return null;
            if (WarningRules.inEffect(props, now) && (top == null || before(props, top, now))) top = props;
        }
        if (top == null || !WarningRules.leads(top) || !RANKS.containsKey(WarningRules.str(top, "event"))) return null;
        JSONObject alert = new JSONObject().put("event", Lang.event(es, WarningText.event(top)));
        String zone = PlaceClock.zoneAt(lat, lon);
        if (zone != null) alert.put("zone", zone);
        if (begins(top, now) > 0) alert.put("from", WarningRules.str(top, "onset"));
        if (WarningRules.openEnded(top)) alert.put("open", iso(now + OPEN_SHOWN_MS));
        else alert.put("until", WarningRules.endText(top));
        // With a phone's clock that is ahead, one in effect would be gone (WarningRules.widgetNow).
        return own - now > 60_000 ? alert.put("fast", own - now) : alert;
    }

    /** The graver, then the one that has begun, then the newer: a thunderstorm warning often weighs what the tornado watch it's in does. */
    private static boolean before(JSONObject a, JSONObject b, long now) {
        if (rank(a) != rank(b)) return rank(a) > rank(b);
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
