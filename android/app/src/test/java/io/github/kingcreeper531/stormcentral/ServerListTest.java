package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;

/** Our server's list instead of the weather service's. src/lib/alerting/server-list.test.ts holds the page's code to the same file. */
public class ServerListTest {

    private static final String CHANGED = "2026-05-20T21:14:00.000Z";
    private JSONArray warnings;
    private long now;

    @Before
    public void load() throws Exception {
        JSONObject file = WarningRulesTest.checks("server-list-checks.json");
        warnings = file.getJSONArray("warnings");
        now = IsoTime.parse(file.getString("now"));
    }

    private JSONObject form(String id, String form) throws JSONException {
        for (int i = 0; i < warnings.length(); i++) {
            if (warnings.getJSONObject(i).getJSONObject("ours").getString("id").endsWith("." + id)) return new JSONObject(warnings.getJSONObject(i).getJSONObject(form).toString());
        }
        throw new AssertionError(id);
    }

    /** What our server answers with these. */
    private JSONObject ours(String... ids) throws JSONException {
        JSONArray alerts = new JSONArray();
        for (String id : ids) alerts.put(form(id, "ours"));
        return new JSONObject().put("alerts", alerts).put("updated", CHANGED).put("listChanged", CHANGED);
    }

    /** What the weather service answers with these. */
    private JSONObject nws(String... ids) throws JSONException {
        JSONArray features = new JSONArray();
        for (String id : ids) features.put(form(id, "nws"));
        return new JSONObject().put("features", features).put("updated", CHANGED);
    }

    private static List<JSONObject> read(JSONObject list) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        JSONArray features = list.getJSONArray("features");
        for (int i = 0; i < features.length(); i++) {
            JSONObject props = AlertReader.read(features.opt(i));
            if (props != null) out.add(props);
        }
        return out;
    }

    @Test
    public void isToldLikeTheWeatherServicesOwn() throws Exception {
        for (int i = 0; i < warnings.length(); i++) {
            JSONObject w = warnings.getJSONObject(i);
            String name = w.getString("name");
            JSONObject a = AlertReader.read(w.getJSONObject("nws"));
            JSONObject list = ServerList.asNws(new JSONObject().put("alerts", new JSONArray().put(w.getJSONObject("ours"))).put("listChanged", CHANGED));
            assertEquals(name, CHANGED, list.getString("updated"));
            JSONObject b = AlertReader.read(list.getJSONArray("features").get(0));
            JSONObject none = new JSONObject();
            assertEquals(name, WarningRules.namesOf(a, none, "home"), WarningRules.namesOf(b, none, "home"));
            assertEquals(name, WarningRules.dangerLevel(a), WarningRules.dangerLevel(b), 0);
            assertEquals(name, WarningRules.danger(a), WarningRules.danger(b));
            assertEquals(name, WarningRules.tornadoPossible(a), WarningRules.tornadoPossible(b));
            assertEquals(name, WarningRules.floodLevel(a), WarningRules.floodLevel(b));
            assertEquals(name, WarningRules.endOf(a), WarningRules.endOf(b));
            assertEquals(name, WarningRules.openEnded(a), WarningRules.openEnded(b));
            assertEquals(name, WarningRules.inEffect(a, now), WarningRules.inEffect(b, now));
            for (String key : new String[] {"id", "event", "areaDesc", "description"}) assertEquals(name + " " + key, a.getString(key), b.getString(key));
            assertEquals(name, String.valueOf(a.opt(NightRules.AREA)), String.valueOf(b.opt(NightRules.AREA)));
        }
    }

    /** As on December 28, 2026: a warning is out, the weather service gives errors for half an hour, and another one comes. */
    @Test
    public void playsTheHalfHourWithoutTheWeatherService() throws Exception {
        JSONObject told = new JSONObject(), levels = new JSONObject();
        assertEquals("[Tornado Warning]", tell(told, levels, nws("a1")));
        assertEquals("[]", tell(told, levels, nws("a1")));
        // Our server knows the first and the new one, and that there may be more.
        JSONObject stand = ServerList.asNws(ours("a1", "b1").put("partial", true));
        assertFalse(stand.has("updated"));
        assertEquals("[Severe Thunderstorm Warning]", tell(told, levels, stand));
        assertEquals("[]", tell(told, levels, stand));
        // It knows of none: nothing is told, and nothing forgotten.
        String before = told.toString();
        assertEquals("[]", tell(told, levels, ServerList.asNws(ours().put("partial", true))));
        assertEquals(before, told.toString());
        // The weather service is back: neither is news.
        assertEquals("[]", tell(told, levels, nws("a1", "b1")));
        assertEquals(before, told.toString());
        // Taken back meanwhile, the first goes by the weather service's lists as always.
        JSONObject missing = new JSONObject();
        List<JSONObject> left = read(nws("b1"));
        List<String> gone = new ArrayList<>();
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, left, "home", now, new JSONObject(), now)) if (n.gone) gone.add(n.event);
        assertEquals("[2026.KOAX.TO.W.0029]", gone.toString());
        assertFalse(WarningRules.goneForGood(missing, gone.get(0), "home", now));
        assertTrue(WarningRules.goneForGood(missing, gone.get(0), "home", now + 60_000));
    }

    private String tell(JSONObject told, JSONObject levels, JSONObject list) throws JSONException {
        List<String> events = new ArrayList<>();
        for (WarningRules.News n : WarningRules.newsFor(told, levels, read(list), "home", now)) {
            WarningRules.remember(told, levels, n);
            events.add(n.props.getString("event"));
        }
        return events.toString();
    }

    @Test
    public void takesAListForWholeOnlyWhenOurServerDoes() throws Exception {
        assertEquals(CHANGED, ServerList.asNws(ours("a1")).getString("updated"));
        assertEquals(CHANGED, ServerList.asNws(ours()).getString("updated"));
        for (JSONObject part : new JSONObject[] {ours("a1").put("partial", true), ours("a1").put("unread", 1), ours("a1").put("old", 240), ours("a1").put("from", "iem")}) {
            assertFalse(part.toString(), ServerList.asNws(part).has("updated"));
            assertEquals(CHANGED, ServerList.asNws(part).getString("changed"));
        }
        // The older of the two times: what was taken back since isn't told again.
        assertEquals("2026-05-20T21:03:00.000Z", ServerList.asNws(ours("a1").put("partial", true).put("othersUpdated", "2026-05-20T21:03:00.000Z")).getString("changed"));
        assertFalse(ServerList.asNws(new JSONObject().put("alerts", new JSONArray())).has("updated"));
        assertNull(ServerList.asNws(new JSONObject().put("error", "HTTP 502")));
        assertNull(ServerList.asNws(ours().put("covered", false)));
    }

    /** The high wind warning was sent at 20:00 UTC, for whole counties; the tornado warning at 21:00 has its outline. */
    @Test
    public void takesFromTheMapOnlyWhatIsNewerThanThePlacesLastList() throws Exception {
        long at = IsoTime.parse("2026-05-20T21:10:00Z"), early = IsoTime.parse("2026-05-20T20:03:00Z");
        JSONObject map = ServerList.asNws(ours("g1", "a1").put("partial", true).put("othersUpdated", CHANGED));
        List<JSONObject> read = read(map);
        assertTrue(ServerList.isOld(map, read.get(0), at, now));
        assertFalse(ServerList.isOld(map, read.get(1), at, now));
        // The list may have been too early for it, there was none yet, or its time can't be right.
        for (long listed : new long[] {early, 0, now + 1}) assertFalse(ServerList.isOld(map, read.get(0), listed, now));
        // Not from the map: our server knows from the list itself that it's out.
        assertFalse(ServerList.isOld(ServerList.asNws(ours("g1").put("partial", true)), read.get(0), at, now));
    }

    /** From the map or the archive: without the text, or without a name the weather service's list has too. */
    @Test
    public void readsTheLeanOnes() throws Exception {
        JSONObject emergency = form("d1", "ours").put("description", "").put("lean", true).put("tags", new JSONArray().put("TORNADO EMERGENCY").put("PDS"));
        emergency.remove("hazards");
        JSONObject nameless = form("a1", "ours").put("id", "somewhere-else");
        nameless.remove("vtec");
        JSONObject list = ServerList.asNws(new JSONObject().put("listChanged", CHANGED).put("alerts", new JSONArray().put(emergency).put(nameless)));
        List<JSONObject> read = read(list);
        assertEquals(1, read.size());
        assertTrue(WarningRules.tornadoEmergency(read.get(0)));
        // The archive doesn't know how severe it is, and says so.
        for (String severity : new String[] {"Unknown", "Extreme"}) {
            JSONObject named = ServerList.asNws(new JSONObject().put("alerts", new JSONArray().put(form("a1", "ours").put("severity", severity))));
            assertEquals(severity.equals("Extreme"), named.getJSONArray("features").getJSONObject(0).getJSONObject("properties").has("severity"));
        }
        // Named by the office's headline alone.
        JSONObject headed = form("d1", "ours").put("description", "At 412 PM CDT, a tornado was located over Lincoln.").put("tags", new JSONArray());
        assertTrue(WarningRules.tornadoEmergency(read(ServerList.asNws(new JSONObject().put("alerts", new JSONArray().put(headed)))).get(0)));
        // It would be told again under its other name, so it's left out, and then the list isn't whole.
        assertFalse(list.has("updated"));
        JSONObject flood = form("f1", "ours").put("description", "").put("lean", true);
        flood.remove("vtec");
        assertTrue(WarningRules.openEnded(read(ServerList.asNws(new JSONObject().put("alerts", new JSONArray().put(flood)))).get(0)));
        // One that nobody can read is counted, not lost.
        JSONObject broken = ServerList.asNws(new JSONObject().put("listChanged", CHANGED).put("alerts", new JSONArray().put(new JSONObject().put("id", "x"))));
        assertEquals(1, broken.getJSONArray("features").length());
        assertEquals(0, read(broken).size());
    }
}
