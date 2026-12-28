package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.util.ArrayList;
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
            for (String key : new String[] {"zone", "until", "open", "from"}) {
                String at = c.getString("name") + ", " + key;
                if (key.equals("zone")) assertEquals(at, says.optString(key), alert.optString(key));
                else assertEquals(at, IsoTime.parse(says.optString(key)), IsoTime.parse(alert.optString(key)));
            }
        }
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
