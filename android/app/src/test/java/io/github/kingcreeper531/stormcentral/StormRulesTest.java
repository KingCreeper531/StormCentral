package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Locale;

/** Which storm a place is told of, and which beside it: the same cases as src/lib/alerting/extras.test.ts. */
public class StormRulesTest {

    private static final long NOW = 1_776_000_000_000L;
    private static final long MINUTE = 60_000L;
    private static final String RAIN = "{\"id\":\"TLX-A0\",\"also\":[\"INX-K2\"],\"level\":1}";
    private static final String TORNADO = "{\"id\":\"TLX-C1\",\"level\":4,\"tvs\":\"TVS\"}";

    private final JSONObject seen = new JSONObject();

    private static JSONArray storms(String... list) throws JSONException {
        return new JSONObject("{\"storms\":[" + String.join(",", list) + "]}").optJSONArray("storms");
    }

    @Test
    public void whatIsMostLikelyOnlyRainIsNotTold() throws JSONException {
        JSONArray loud = StormRules.loud(storms("{\"id\":\"TLX-Q1\",\"level\":0,\"quiet\":true}", RAIN));
        assertEquals(1, loud.length());
        assertEquals("TLX-A0", loud.optJSONObject(0).optString("id"));
        assertEquals(0, StormRules.loud(null).length());
    }

    /** What is told of these, and named beside it: "TLX-C1 TLX-A0"; null for nothing. All of it counts as told then. */
    private String tell(long now, String... list) throws JSONException {
        return tell("home", 35.4, now, list);
    }

    private String tell(String id, double lat, long now, String... list) throws JSONException {
        JSONArray storms = storms(list);
        JSONObject s = StormRules.toAnnounce(storms, seen, id, lat, -97.5, now);
        if (s == null) return null;
        JSONObject first = StormRules.toldFirst(storms, s, seen, id, lat, -97.5, now);
        StormRules.tell(seen, id, String.format(Locale.US, "%.3f,%.3f", lat, -97.5), s, now);
        if (first != null) StormRules.tell(seen, id, String.format(Locale.US, "%.3f,%.3f", lat, -97.5), first, now);
        return s.optString("id", "") + (first == null ? "" : " " + first.optString("id", ""));
    }

    @Test
    public void theMostDangerousAndTheSoonestBesideItOnce() throws JSONException {
        assertEquals("TLX-C1 TLX-A0", tell(NOW, RAIN, TORNADO));
        assertNull(tell(NOW + 15 * MINUTE, RAIN, TORNADO));
        assertNull(tell(NOW + 15 * MINUTE, RAIN));
    }

    @Test
    public void aStormIsKnownByTheNameAnotherRadarGivesIt() throws JSONException {
        assertEquals("TLX-A0", tell(NOW, RAIN));
        assertNull(tell(NOW + 15 * MINUTE, "{\"id\":\"INX-K2\",\"level\":1}"));
        assertNull(tell(NOW + 15 * MINUTE, "{\"id\":\"VNX-Q1\",\"also\":[\"INX-K2\"],\"level\":1}"));
        assertEquals("VNX-Q1", tell(NOW + 30 * MINUTE, "{\"id\":\"VNX-Q1\",\"also\":[\"INX-K2\"],\"level\":4,\"tvs\":\"TVS\"}"));
    }

    @Test
    public void hailNobodyCouldLookForIsNotNone() throws JSONException {
        assertEquals("BOX-M9", tell(NOW, "{\"id\":\"TLX-A1\",\"level\":1}", "{\"id\":\"BOX-M9\",\"level\":0,\"hailUnseen\":true,\"maxDbz\":62}").split(" ")[0]);
        assertEquals(0, StormRules.danger(new JSONObject("{\"level\":0,\"hailUnseen\":true,\"maxDbz\":50}")));
    }

    @Test
    public void onlyAStormToldForItsRainLosesItsMinutes() throws JSONException {
        assertEquals(false, StormRules.vague(new JSONObject("{\"onlyRain\":true,\"etaMin\":15}")));
        assertEquals(true, StormRules.vague(new JSONObject("{\"onlyRain\":true,\"etaMin\":16}")));
        assertEquals(false, StormRules.vague(new JSONObject("{\"etaMin\":40}")));
        assertEquals(true, StormRules.maybeSoon(new JSONObject("{\"etaMin\":30}")));
        assertEquals(false, StormRules.maybeSoon(new JSONObject("{\"etaMin\":31}")));
    }

    @Test
    public void aPlaceJustSavedIsNotToldAgain() throws JSONException {
        assertEquals("TLX-A0", tell("current", 35.22, NOW, RAIN));
        // 200 m off, by the storm's other name, and with My location gone on.
        String same = "{\"id\":\"INX-K2\",\"level\":1}";
        assertNull(tell("home", 35.2218, NOW + MINUTE, same));
        assertEquals("INX-K2", tell("work", 35.25, NOW + 2 * MINUTE, same));
        // It got worse, and later it's news again.
        assertEquals("INX-K2", tell("home", 35.2218, NOW + 3 * MINUTE, "{\"id\":\"INX-K2\",\"level\":4,\"tvs\":\"TVS\"}"));
        assertNull(tell("again", 35.2218, NOW + 4 * MINUTE, same));
        assertEquals("INX-K2", tell("again", 35.2218, NOW + 94 * MINUTE, same));
    }

    @Test
    public void lightningToo() throws JSONException {
        // One from before this version has only its time: it's the place's own.
        JSONObject last = new JSONObject().put("home", StormRules.note(NOW, 0, "35.220,-97.440")).put("old", NOW);
        assertEquals(0, StormRules.told(last, "home", 35.22, -97.44, "", 0, NOW, 45 * MINUTE));
        assertEquals(0, StormRules.told(last, "saved", 35.2218, -97.44, "", 0, NOW, 45 * MINUTE));
        assertEquals(-1, StormRules.told(last, "current", 35.4, -97.44, "", 0, NOW, 45 * MINUTE));
        assertEquals(0, StormRules.told(last, "old", 35.4, -97.44, "", 0, NOW, 45 * MINUTE));
        assertEquals(-1, StormRules.told(last, "home", 35.22, -97.44, "", 0, NOW + 45 * MINUTE, 45 * MINUTE));
    }

    /** The minutes at which somebody at 60 mph is told, checked every five minutes. */
    private static String drive(int from, int to) throws JSONException {
        JSONObject last = new JSONObject();
        StringBuilder told = new StringBuilder();
        for (int mile = 0; mile <= 60; mile += 5) {
            double lat = 35 + mile / 69.05;
            long now = NOW + mile * MINUTE;
            boolean none = mile > from && mile < to;
            StormRules.Told t = StormRules.lightning(last, "current", lat, -97.44, now, 45 * MINUTE);
            if (t == StormRules.Told.LOOK && none) StormRules.clear(last, "current");
            if (t != StormRules.Told.NO || none) continue;
            StormRules.tellLightning(last, "current", String.format(Locale.US, "%.3f,%.3f", lat, -97.44), now, 45 * MINUTE);
            told.append(mile).append(' ');
        }
        return told.toString();
    }

    @Test
    public void anotherStormsLightningIsNews() throws JSONException {
        assertEquals("0 40 ", drive(12, 38));
        // A few miles apart: a check in between saw none.
        assertEquals("0 20 50 ", drive(10, 20));
        assertEquals("0 30 60 ", drive(0, 0));
        // The same storm isn't, and another one is at once.
        assertEquals("TLX-A0", tell("current", 35, NOW, RAIN));
        assertNull(tell("current", 35.5, NOW + 40 * MINUTE, RAIN));
        assertEquals("TLX-B9", tell("current", 35.5, NOW + 40 * MINUTE, "{\"id\":\"TLX-B9\",\"level\":1}"));
    }

    @Test
    public void aPlaceSavedWhereItWasToldStaysTold() throws JSONException {
        JSONObject last = new JSONObject();
        StormRules.tellLightning(last, "current", "35.000,-97.440", NOW, 45 * MINUTE);
        StormRules.tellLightning(last, "current", "35.500,-97.440", NOW + 30 * MINUTE, 45 * MINUTE);
        assertEquals(StormRules.Told.YES, StormRules.lightning(last, "home", 35, -97.44, NOW + 40 * MINUTE, 45 * MINUTE));
        assertEquals(StormRules.Told.NO, StormRules.lightning(last, "home", 35, -97.44, NOW + 46 * MINUTE, 45 * MINUTE));
        StormRules.tellLightning(last, "home", "35.000,-97.440", NOW + 46 * MINUTE, 45 * MINUTE);
        assertEquals(2, last.length());
    }

    @Test
    public void aClockThatWasAheadSilencesNothing() throws JSONException {
        assertEquals("TLX-A0", tell(NOW + 24 * 60 * MINUTE, RAIN));
        assertEquals("TLX-A0", tell(NOW, RAIN));
        assertNull(tell(NOW - 4 * MINUTE, RAIN));
    }
}
