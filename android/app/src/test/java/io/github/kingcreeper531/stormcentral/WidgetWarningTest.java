package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** What Android puts on the widgets itself is what the page would (src/lib/alerting/widget-warning.test.ts, with the same file). */
public class WidgetWarningTest {

    private static final long NOW = IsoTime.parse("2026-05-20T21:00:00Z");

    private static JSONObject of(JSONArray listed, boolean es, long own) throws JSONException {
        List<JSONObject> read = new ArrayList<>();
        for (int i = 0; i < listed.length(); i++) read.add(AlertReader.read(new JSONObject().put("properties", listed.getJSONObject(i))));
        return WidgetWarning.of(read, es, 35.22, -97.44, NOW, own);
    }

    @Test
    public void saysTheOneThePageWould() throws Exception {
        JSONArray cases = WarningRulesTest.checks("widget-checks.json").getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject alert = of(c.getJSONArray("listed"), c.optBoolean("es"), NOW);
            if (c.optBoolean("left")) {
                assertNull(c.getString("name"), alert);
                continue;
            }
            assertNotNull(c.getString("name"), alert);
            JSONObject says = c.getJSONObject("says");
            assertEquals(c.getString("name"), says.getString("event"), alert.getString("event"));
            assertEquals(c.getString("name"), says.optBoolean("vague"), alert.optBoolean("vague"));
            assertEquals(c.getString("name"), says.getInt("urgency"), alert.getInt("urgency"));
            assertEquals(c.getString("name"), says.getInt("rank"), alert.getInt("rank"));
            assertEquals(c.getString("name"), says.getString("id"), alert.getString("id"));
            for (String key : new String[] {"zone", "until", "open", "from"}) {
                String at = c.getString("name") + ", " + key;
                if (key.equals("zone")) assertEquals(at, says.optString(key), alert.optString(key));
                else assertEquals(at, IsoTime.parse(says.optString(key)), IsoTime.parse(alert.optString(key)));
            }
        }
    }

    private static JSONObject shown(String event, int rank, String id) throws JSONException {
        return new JSONObject().put("event", event).put("rank", rank).put("id", id).put("until", "2026-05-20T21:45:00Z");
    }

    @Test
    public void aMessageAboutOneLeavesAGraverOne() throws Exception {
        JSONObject tornado = shown("Tornado Warning", 120, "KOUN.TO.W.0029"), storm = shown("Severe Thunderstorm Warning", 85, "KOUN.SV.W.0101");
        assertEquals(false, WidgetWarning.givesWay(tornado, storm, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(storm, tornado, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(null, storm, true, NOW));
        // Once it's over, by a clock that is ahead too.
        long over = IsoTime.parse("2026-05-20T21:45:00Z");
        assertEquals(true, WidgetWarning.givesWay(tornado, storm, true, over));
        JSONObject fast = shown("Tornado Warning", 120, "KOUN.TO.W.0029").put("fast", 7_200_000);
        assertEquals(false, WidgetWarning.givesWay(fast, storm, true, over));
        assertEquals(true, WidgetWarning.givesWay(fast, storm, true, over + 7_200_000));
        // The same one, lowered; as grave, the newer, but not one still to begin.
        assertEquals(true, WidgetWarning.givesWay(shown("Tornado Warning", 1130, "KOUN.TO.W.0029"), tornado, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(storm, shown("Tornado Watch", 85, "KWNS.TO.A.0200"), true, NOW));
        // "urgency": null says as little as none.
        JSONObject none = shown("Severe Thunderstorm Warning", 85, "KOUN.SV.W.0085").put("urgency", JSONObject.NULL);
        assertEquals(true, WidgetWarning.givesWay(none, shown("Tornado Warning", 120, "KOUN.TO.W.0031").put("urgency", 2120), true, NOW));
        assertEquals(false, WidgetWarning.givesWay(none, shown("Tornado Watch", 84, "KWNS.TO.A.0201").put("urgency", 84), true, NOW));
        assertEquals(false, WidgetWarning.givesWay(storm, shown("Tornado Watch", 85, "KWNS.TO.A.0200").put("from", "2026-05-20T22:00:00Z"), true, NOW));
        // Without a rank nobody knows what stands there: only for the worst.
        JSONObject old = new JSONObject().put("event", "Aviso de tornado").put("until", "2026-05-20T21:45:00Z");
        assertEquals(false, WidgetWarning.givesWay(old, tornado, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(old, shown("Tornado Warning", 1130, "KOUN.TO.W.0030"), true, NOW));
        assertEquals(true, WidgetWarning.givesWay(old, shown("Flash Flood Emergency", 160, "KOUN.FF.W.0030"), true, NOW));
    }

    @Test
    public void anOrderTakesTheWatchsPlaceAndNoWatchTakesAnOrders() throws Exception {
        JSONObject order = shown("Evacuation Immediate", 52, "order").put("urgency", 1_052), watch = shown("Tornado Watch", 85, "KWNS.TO.A.0200").put("urgency", 85);
        assertEquals(true, WidgetWarning.givesWay(watch, order, true, NOW));
        assertEquals(false, WidgetWarning.givesWay(order, watch, true, NOW));
        // What an older page or runner put there has the rank alone: the two are compared by that, and an emergency isn't taken for less.
        JSONObject emergency = shown("Flash Flood Emergency", 150, "KOUN.FF.W.0030"), storm = shown("Severe Thunderstorm Warning", 85, "KOUN.SV.W.0101").put("urgency", 1_085);
        assertEquals(false, WidgetWarning.givesWay(emergency, storm, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(shown("Tornado Watch", 50, "KWNS.WS.A.0200"), storm, true, NOW));
        assertEquals(false, WidgetWarning.givesWay(emergency.put("at", NOW), storm.put("at", NOW - 60_000), false, NOW));
    }

    /** One as our server sends it, put as Android puts it. */
    private static JSONObject sent(String event, String number, int flags, int danger) throws JSONException {
        long at = NOW / 1000 - 60;
        JSONObject text = new JSONObject().put("v", 1).put("t", "warn").put("at", at * 1000).put("k", "2026." + number).put("i", "urn:x").put("e", event)
                .put("s", at).put("x", at + 2_700).put("d", danger).put("f", flags).put("h", event).put("g", new JSONArray("[[34,-98,36,-98,36,-97,34,-97]]"));
        PushMessage m = PushMessage.read(text.toString());
        assertEquals(event, PushMessage.Kind.WARNING, m.kind);
        return WidgetWarning.of(Collections.singletonList(m.warning), false, 35.22, -97.44, NOW, NOW);
    }

    /** One as the weather service lists it. */
    private static JSONObject listed(String event, String severity, String tag, String value) throws JSONException {
        JSONObject parameters = new JSONObject();
        if (tag != null) parameters.put(tag, new JSONArray().put(value));
        return of(new JSONArray().put(new JSONObject().put("id", event).put("event", event).put("status", "Actual").put("messageType", "Alert").put("severity", severity)
                .put("sent", "2026-05-20T20:55:00Z").put("expires", "2026-05-20T21:45:00Z").put("ends", "2026-05-20T21:45:00Z").put("parameters", parameters)), false, NOW);
    }

    @Test
    public void aMessagesWarningWeighsAsMuchAsAListedOne() throws Exception {
        JSONObject tornado = sent("Tornado Warning", "KOUN.TO.W.0029", 0, 0);
        assertEquals(true, WidgetWarning.givesWay(listed("Severe Thunderstorm Warning", "Severe", "thunderstormDamageThreat", "DESTRUCTIVE"), tornado, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(listed("Hurricane Warning", "Extreme", null, null), tornado, true, NOW));
        assertEquals(true, WidgetWarning.givesWay(listed("Severe Thunderstorm Warning", "Severe", null, null), sent("Flash Flood Warning", "KOUN.FF.W.0030", 0, 0), true, NOW));
        JSONObject old = new JSONObject().put("event", "Aviso de tormenta").put("until", "2026-05-20T21:45:00Z");
        assertEquals(true, WidgetWarning.givesWay(old, sent("Flash Flood Warning", "KOUN.FF.W.0031", 2, 3), true, NOW));
        // And the other way round.
        assertEquals(false, WidgetWarning.givesWay(listed("Tornado Warning", "Extreme", null, null), sent("Severe Thunderstorm Warning", "KOUN.SV.W.0101", 128, 2), true, NOW));
    }

    @Test
    public void aListFromBeforeItTakesNoneAway() throws Exception {
        JSONObject tornado = shown("Tornado Warning", 120, "KOUN.TO.W.0029").put("at", NOW - 30_000);
        JSONObject storm = shown("Severe Thunderstorm Warning", 85, "KOUN.SV.W.0101");
        assertEquals(false, WidgetWarning.givesWay(tornado, storm.put("at", NOW - 60_000), false, NOW));
        assertEquals(true, WidgetWarning.givesWay(tornado, storm.put("at", NOW - 1_000), false, NOW));
        // The clock was wrong when that was written.
        assertEquals(true, WidgetWarning.givesWay(tornado.put("at", NOW + 3_600_000), storm.put("at", NOW - 60_000), false, NOW));
    }

    @Test
    public void drawsNothingAnewForATimeNobodySees() throws Exception {
        JSONObject a = new JSONObject().put("event", "Hurricane Warning").put("open", "2026-05-21T21:00:00Z").put("at", 1);
        JSONObject b = new JSONObject().put("event", "Hurricane Warning").put("open", "2026-05-21T21:15:00Z").put("at", 2).put("fast", 90_000);
        assertEquals(true, WidgetWarning.looksLike(a, b));
        assertEquals(false, WidgetWarning.looksLike(a, new JSONObject(b.toString()).put("vague", true)));
        assertEquals(false, WidgetWarning.looksLike(a, shown("Hurricane Warning", 110, "x")));
    }

    @Test
    public void numbersThemWithoutTheYear() {
        assertEquals("KOUN.TO.W.0029", WidgetWarning.number("2026.KOUN.TO.W.0029"));
        assertEquals("urn:oid:2.49.0.1.840.0.1", WidgetWarning.number("urn:oid:2.49.0.1.840.0.1"));
    }

    @Test
    public void ranksThemAsThePageDoes() throws Exception {
        String page = WarningRulesTest.source("src/lib/alerts.ts");
        String table = page.substring(page.indexOf("const BASE_RANK"), page.indexOf("const CATEGORY_RANK"));
        Map<String, Integer> ranks = new HashMap<>();
        for (Matcher m = Pattern.compile("\"([^\"]+)\": (\\d+),").matcher(table); m.find(); ) ranks.put(m.group(1), Integer.valueOf(m.group(2)));
        assertEquals(ranks, WidgetWarning.RANKS);
    }

    @Test
    public void keepsItForAPhoneWhoseClockIsAhead() throws Exception {
        JSONArray listed = WarningRulesTest.checks("widget-checks.json").getJSONArray("cases").getJSONObject(0).getJSONArray("listed");
        assertEquals(7_200_000, of(listed, false, NOW + 7_200_000).getLong("fast"));
        assertEquals(false, of(listed, false, NOW + 30_000).has("fast"));
        assertEquals(false, of(listed, false, NOW - 7_200_000).has("fast"));
    }
}
