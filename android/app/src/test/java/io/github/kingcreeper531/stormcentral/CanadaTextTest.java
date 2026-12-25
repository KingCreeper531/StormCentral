package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/** Environment Canada's warnings on Android, on the same list the page's tests run (src/lib/feeds/canada-alerts.test.ts). */
public class CanadaTextTest {

    private static final long MINUTE = 60_000L;

    private static JSONArray cases() throws IOException, JSONException {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/alerting/canada-checks.json").exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/alerting/canada-checks.json").toPath()), StandardCharsets.UTF_8)).getJSONArray("cases");
    }

    private static List<JSONObject> listed(JSONObject... alerts) throws JSONException {
        JSONArray all = new JSONArray();
        for (JSONObject a : alerts) all.put(a);
        JSONArray features = CanadaText.asNws(new JSONObject().put("alerts", all)).getJSONArray("features");
        List<JSONObject> out = new ArrayList<>();
        for (int i = 0; i < features.length(); i++) out.add(features.getJSONObject(i).getJSONObject("properties"));
        return out;
    }

    @Test
    public void saysWhatThePageSays() throws Exception {
        JSONArray cases = cases();
        assertTrue(cases.length() > 10);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject alert = c.getJSONObject("alert");
            long at = IsoTime.parse(c.getString("at"));
            assertEquals(c.getString("title"), CanadaText.title(alert, c.getString("place")));
            assertEquals(c.getString("en"), WarningText.body(alert, new ArrayList<JSONObject>(), at, false, true));
            assertEquals(c.getString("es"), WarningText.body(alert, new ArrayList<JSONObject>(), at, true, true));
            assertEquals(c.getDouble("level"), WarningRules.dangerLevel(alert), 0);
            JSONObject only = new JSONObject();
            for (String kind : new String[] {"tornado", "tropical", "severe", "flood", "fire", "winter", "heat", "wind", "other"}) only.put(kind, kind.equals(c.getString("category")));
            assertTrue(alert.getString("event"), WarningRules.wanted(alert, new JSONObject().put("categories", only)));
            only.put(c.getString("category"), false);
            assertFalse(alert.getString("event"), WarningRules.wanted(alert, new JSONObject().put("categories", only)));
        }
    }

    /** An alert keeps its number in a region however often it's published anew. */
    @Test
    public void tellsOnceAndAgainWhenItGetsWorse() throws Exception {
        JSONObject alert = cases().getJSONObject(0).getJSONObject("alert");
        long now = IsoTime.parse(cases().getJSONObject(0).getString("at"));
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        int[] news = new int[4];
        String[] severity = {"Moderate", "Moderate", "Severe", "Moderate"};
        for (int i = 0; i < severity.length; i++) {
            JSONObject again = new JSONObject(alert.toString()).put("severity", severity[i]).put("sent", "2026-12-24T19:0" + i + ":00-05:00");
            for (WarningRules.News n : WarningRules.newsFor(told, levels, listed(again), "home", now + i * MINUTE)) {
                WarningRules.remember(told, levels, n);
                news[i]++;
            }
        }
        assertEquals("[1, 0, 1, 0]", java.util.Arrays.toString(news));
        // Off the list before its end: missing, and gone once a second list lacks it too.
        List<WarningRules.News> since = WarningRules.sinceTold(told, levels, listed(), "home", now);
        assertFalse(since.isEmpty());
        for (WarningRules.News n : since) assertTrue(n.gone && n.event.startsWith("eccc:"));
    }

    @Test
    public void takesNothingDownByAListThatMayLackSome() throws Exception {
        JSONObject answer = new JSONObject().put("alerts", new JSONArray()).put("updated", "2026-12-25T00:05:57Z").put("listChanged", "2026-12-25T00:05:57Z");
        assertEquals("2026-12-25T00:05:57Z", CanadaText.asNws(answer).getString("updated"));
        assertEquals(IsoTime.NONE, IsoTime.parse(WarningRules.str(CanadaText.asNws(answer.put("partial", true)), "updated")));
        assertTrue(CanadaText.saysNothing(CanadaText.asNws(answer)));
        assertFalse(CanadaText.saysNothing(CanadaText.asNws(new JSONObject().put("alerts", new JSONArray()).put("listChanged", "2026-12-25T00:05:57Z"))));
        // No list at all is no "nothing out there".
        assertFalse(CanadaText.asNws(new JSONObject().put("error", "x")).has("features"));
    }

    @Test
    public void knowsATextThatAndroidCutShort() {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < 1500; i++) text.append((char) ('a' + i % 26));
        String body = text.toString();
        assertTrue(WarningRules.says(body, body));
        assertTrue(WarningRules.says(body.substring(0, 1024), body));
        assertFalse(WarningRules.says(body.substring(0, 40), body));
        assertFalse(WarningRules.says("b" + body.substring(1, 1024), body));
    }
}
