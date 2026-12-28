package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.TreeSet;

/** The page answers to the same stories: src/lib/alerting/quiet-floods.test.ts. */
public class FloodsTest {
    private static final long START = IsoTime.parse("2026-12-25T11:00:00Z");
    private static final long MINUTE = 60_000;
    private static final JSONObject AROUND = new JSONObject("{\"type\":\"Polygon\",\"coordinates\":[[[-96,29.5],[-95,29.5],[-95,30],[-96,30],[-96,29.5]]]}");

    private static JSONObject flood(String name, JSONObject f, String step, int at) throws Exception {
        String what = step.isEmpty() ? "Flooding caused by excessive rainfall is expected" : step.equals("?") ? "No flooding is currently forecast" : step.contains(" ") ? step : step + " flooding is forecast";
        String where = f.getString("where").isEmpty() ? "Portions of Harris County" : f.getString("where");
        JSONObject props = new JSONObject().put("id", name + "-" + at).put("event", "Flood Warning").put("sent", iso(at)).put("expires", iso(at + 600)).put("ends", iso(2000)).put("name", name)
                .put("description", step.equals("-") ? "Water is rising." : "* WHAT..." + what + ".\n\n* WHERE..." + where + ".")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O." + (at > 0 ? "CON" : "NEW") + ".KHGX." + f.getString("number") + ".000000T0000Z-261226T2020Z/")));
        return f.getBoolean("outline") ? props.put(NightRules.AREA, AROUND) : props;
    }

    private static String iso(int minutes) {
        return java.time.Instant.ofEpochMilli(START + minutes * MINUTE).toString().replace("Z", "+00:00");
    }

    /** What AlertsWorker.announce does with them; `whole`: from a list, or one message of our server's at a time. */
    private static List<TreeSet<String>> tell(JSONObject told, JSONObject levels, JSONObject rang, List<JSONObject> listed, boolean whole, long now) throws Exception {
        List<TreeSet<String>> out = new ArrayList<>();
        out.add(new TreeSet<String>());
        out.add(new TreeSet<String>());
        List<WarningRules.News> news = new ArrayList<>(WarningRules.newsFor(told, levels, listed, "home", now));
        news.sort((a, b) -> Double.compare(b.level, a.level));
        Floods.seen(rang, told, listed, whole, "home", now);
        for (WarningRules.News n : news) {
            boolean quiet = Floods.isQuiet(rang, told, n, now);
            WarningRules.remember(told, levels, n);
            if (!quiet) Floods.rang(rang, n, now);
            out.get(quiet ? 1 : 0).add(n.props.getString("name"));
        }
        return out;
    }

    private static TreeSet<String> names(JSONArray a) throws Exception {
        TreeSet<String> out = new TreeSet<>();
        for (int i = 0; i < a.length(); i++) out.add(a.getString(i));
        return out;
    }

    @Test
    public void makesASoundWhereThePageDoes() throws Exception {
        JSONArray stories = WarningRulesTest.checks("quiet-floods-checks.json").getJSONArray("stories");
        for (int s = 0; s < stories.length(); s++) {
            JSONObject story = stories.getJSONObject(s);
            JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
            for (int l = 0; l < story.getJSONArray("looks").length(); l++) {
                JSONObject look = story.getJSONArray("looks").getJSONObject(l), steps = look.getJSONObject("listed");
                List<JSONObject> listed = new ArrayList<>();
                for (Iterator<String> it = steps.keys(); it.hasNext(); ) {
                    String name = it.next();
                    listed.add(flood(name, story.getJSONObject("floods").getJSONObject(name), steps.getString(name), look.getInt("at")));
                }
                List<TreeSet<String>> got = tell(told, levels, rang, listed, true, START + look.getInt("at") * MINUTE + 1000);
                String about = story.getString("name") + ", after " + look.getInt("at") + " minutes";
                assertEquals(about, names(look.getJSONArray("rings")), got.get(0));
                assertEquals(about, names(look.getJSONArray("silent")), got.get(1));
            }
        }
    }

    /** Our server's messages come one by one and without a list: then the phone goes by what it saw within the last hour. */
    @Test
    public void goesByItsLastLookWhenOurServerTells() throws Exception {
        JSONObject creek = new JSONObject().put("number", "FL.W.0001").put("where", "Clear Creek at Friendswood").put("outline", true);
        JSONObject other = new JSONObject().put("number", "FL.W.0002").put("where", "Cypress Creek at Kohrville").put("outline", true);
        for (int later : new int[] {30, 90}) {
            JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
            tell(told, levels, rang, Collections.singletonList(flood("creek", creek, "Minor", 0)), false, START);
            assertEquals(later > 60 ? 1 : 0, tell(told, levels, rang, Collections.singletonList(flood("other", other, "Minor", later)), false, START + later * MINUTE).get(0).size());
        }
        // The last list lacks the one that rang: it may be over.
        JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
        tell(told, levels, rang, Collections.singletonList(flood("creek", creek, "Minor", 0)), false, START);
        tell(told, levels, rang, Collections.<JSONObject>emptyList(), true, START + 10 * MINUTE);
        assertEquals(1, tell(told, levels, rang, Collections.singletonList(flood("other", other, "Minor", 20)), false, START + 20 * MINUTE).get(0).size());
    }
}
