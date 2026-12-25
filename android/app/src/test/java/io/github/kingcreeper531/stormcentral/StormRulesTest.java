package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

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

    /** What is told of these, and named beside it: "TLX-C1 TLX-A0"; null for nothing. All of it counts as told then. */
    private String tell(long now, String... list) throws JSONException {
        JSONArray storms = storms(list);
        JSONObject s = StormRules.toAnnounce(storms, seen, "home", now);
        if (s == null) return null;
        JSONObject first = StormRules.toldFirst(storms, s, seen, "home", now);
        StormRules.tell(seen, "home", s, now);
        if (first != null) StormRules.tell(seen, "home", first, now);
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
    }
}
