package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;

/** In which order several new warnings of one check are told (src/lib/alerting/told-first.test.ts, with the same file). */
public class ToldFirstTest {

    private static List<String> told(List<WarningRules.News> news) {
        List<String> out = new ArrayList<>();
        for (WarningRules.News n : news) out.add(WarningText.event(n.props));
        return out;
    }

    private static Collection<WarningRules.News> news(List<JSONObject> alerts, long now) throws JSONException {
        return WarningRules.newsFor(new JSONObject(), new JSONObject(), alerts, "home", now);
    }

    /** As AlertsWorker reads a list: one without an outline gets a square around the place. */
    private static List<JSONObject> read(JSONArray listed) throws JSONException {
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < listed.length(); i++) {
            JSONObject props = AlertReader.read(listed.getJSONObject(i));
            if (!props.has(NightRules.AREA)) NightRules.placeAt(props, 35.22, -97.44);
            out.add(props);
        }
        return out;
    }

    @Test
    public void theGravestFirstAsOnThePage() throws Exception {
        JSONObject file = WarningRulesTest.checks("told-first-checks.json");
        long now = IsoTime.parse(file.getString("now"));
        JSONArray cases = file.getJSONArray("cases");
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONArray order = c.has("android") ? c.getJSONArray("android") : c.getJSONArray("told");
            List<String> expected = new ArrayList<>();
            for (int k = 0; k < order.length(); k++) expected.add(order.getString(k));
            List<JSONObject> alerts = read(c.getJSONArray("listed"));
            assertEquals(c.getString("name"), expected, told(WarningRules.gravestFirst(news(alerts, now), now)));
            // Android puts the newest on top, and the gravest is told first: these keys keep it there all the same.
            String last = "";
            for (WarningRules.News n : WarningRules.gravestFirst(news(alerts, now), now)) {
                String key = WarningRules.sortKey(WarningRules.gravity(n.props, now));
                if (!Floods.is(n.props)) assertEquals(c.getString("name") + ": " + last + " before " + key, true, last.compareTo(key) <= 0);
                if (!Floods.is(n.props)) last = key;
            }
            // Whatever order the list has them in.
            Collections.reverse(alerts);
            assertEquals(c.getString("name") + ", the list turned around", expected, told(WarningRules.gravestFirst(news(alerts, now), now)));
        }
    }

    @Test
    public void everyKindIsAsUrgentAsOnThePage() throws Exception {
        JSONObject file = WarningRulesTest.checks("told-first-checks.json"), kinds = file.getJSONObject("urgency");
        JSONArray ways = file.getJSONArray("ways");
        String now = file.getString("now");
        for (String event : kinds.keySet()) {
            JSONObject kind = kinds.getJSONObject(event);
            for (int i = 0; i < kind.getJSONArray("is").length(); i++) {
                JSONObject way = ways.getJSONObject(i);
                JSONObject props = AlertReader.read(new JSONObject().put("properties", new JSONObject().put("id", event).put("event", event).put("severity", kind.getString("severity")).put("sent", now)
                        .put("expires", "2026-05-20T21:45:00Z").put("description", way.getString("description")).put("parameters", way.getJSONObject("parameters"))));
                assertEquals(event + ", " + way.getString("name"), kind.getJSONArray("is").getDouble(i), WidgetWarning.urgency(props, IsoTime.parse(now)), 0);
            }
        }
    }

    @Test
    public void everyKindHasThePagesRank() throws Exception {
        JSONObject kinds = WarningRulesTest.checks("told-first-checks.json").getJSONObject("kinds");
        for (String name : AlertReader.NAMES) assertEquals(name, true, kinds.has(name));
        for (String name : kinds.keySet()) assertEquals(name, kinds.getInt(name), WidgetWarning.base(name));
    }

    private static JSONObject flood(String id, String how) throws JSONException {
        return new JSONObject().put("id", id).put("event", "Flood Warning").put("sent", "2026-05-20T20:00:00Z").put("expires", "2026-05-21T20:00:00Z").put("description", "* WHAT..." + how + " flooding is occurring.\n\n* WHERE...A river.");
    }

    /** The floods stay as they were: after the others, the worst first. And nothing is lost or told twice on the way. */
    @Test
    public void floodsComeAfterTheOthersAndNoneIsLost() throws Exception {
        long now = IsoTime.parse("2026-05-20T21:00:00Z");
        List<JSONObject> alerts = new ArrayList<>();
        alerts.add(flood("minor", "Minor"));
        alerts.add(flood("major", "Major"));
        for (String event : AlertReader.NAMES) if (!"Flood Warning".equals(event)) alerts.add(new JSONObject().put("id", event).put("event", event).put("sent", "2026-05-20T20:00:00Z").put("expires", "2026-05-21T20:00:00Z"));
        // One with nothing in it but its name.
        alerts.add(new JSONObject().put("id", "bare").put("event", "Dam Break Emergency").put("severity", 7).put("onset", "soon").put("expires", "2026-05-21T20:00:00Z"));
        Collection<WarningRules.News> before = news(alerts, now);
        List<WarningRules.News> after = WarningRules.gravestFirst(before, now);
        assertEquals(before.size(), after.size());
        assertEquals(new HashSet<>(before), new HashSet<>(after));
        assertEquals("Tornado Warning", after.get(0).props.getString("event"));
        assertEquals("major", after.get(after.size() - 2).props.getString("id"));
        assertEquals("minor", after.get(after.size() - 1).props.getString("id"));
    }

    /** On the coast of British Columbia: as urgent as a red one, and by its rank before red rain (src/lib/feeds/canada-alerts.test.ts). */
    @Test
    public void canadasTsunamiBeforeRedRain() throws Exception {
        JSONObject tsunami = new JSONObject().put("source", "eccc").put("said", new JSONObject()).put("event", "Tsunami Warning").put("severity", "Extreme").put("rank", 88);
        JSONObject rain = new JSONObject().put("source", "eccc").put("said", new JSONObject()).put("event", "Rainfall Warning").put("severity", "Extreme").put("rank", 83.2).put("advice", new JSONObject().put("level", "red").put("kind", "flashFlood"));
        assertEquals(2088, WidgetWarning.urgency(tsunami, 0), 0);
        assertEquals(2083.2, WidgetWarning.urgency(rain, 0), 1e-9);
    }

    /** By the rank they come with, whatever their names are. */
    @Test
    public void canadasByTheirColor() throws Exception {
        List<JSONObject> alerts = new ArrayList<>();
        for (Object[] a : new Object[][] {{"Rainfall Warning", 32}, {"Blizzard Warning", 44}, {"Snowfall Warning", 83.2}, {"Tornado Warning", 90}}) alerts.add(new JSONObject().put("source", "eccc").put("id", "eccc:" + a[0]).put("event", a[0]).put("rank", a[1]).put("sent", "2026-05-20T20:00:00Z").put("expires", "2026-05-21T20:00:00Z").put("said", new JSONObject()));
        long now = IsoTime.parse("2026-05-20T21:00:00Z");
        List<String> order = new ArrayList<>();
        for (WarningRules.News n : WarningRules.gravestFirst(news(alerts, now), now)) order.add(n.props.getString("event"));
        assertEquals(java.util.Arrays.asList("Tornado Warning", "Snowfall Warning", "Blizzard Warning", "Rainfall Warning"), order);
    }
}
