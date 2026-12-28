package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.TimeZone;

/** What to do comes first, then when. The page answers to the same list: src/lib/alerting/said.test.ts. */
public class SaidTest {
    @Test
    public void saysWhatToDoFirst() throws Exception {
        TimeZone phone = TimeZone.getDefault();
        try {
            JSONArray all = WarningRulesTest.checks("told-what-to-do-checks.json").getJSONArray("says");
            for (int i = 0; i < all.length(); i++) {
                JSONObject c = all.getJSONObject(i), props = c.getJSONObject("properties");
                TimeZone.setDefault(TimeZone.getTimeZone(c.getString("phone")));
                List<JSONObject> listed = c.has("beside") ? Arrays.asList(props, c.getJSONObject("beside")) : Collections.singletonList(props);
                for (String lang : new String[] {"en", "es"}) {
                    assertEquals(c.getString("name"), c.getString(lang), WarningText.body(props, listed, IsoTime.parse(c.getString("at")), PlaceClock.at(c.getDouble("lat"), c.getDouble("lon")), lang.equals("es"), false, false, c.getString("place")));
                }
            }
        } finally {
            TimeZone.setDefault(phone);
        }
    }

    @Test
    public void wakesNobodyWhenItGotBetter() throws Exception {
        JSONArray all = WarningRulesTest.checks("told-what-to-do-checks.json").getJSONArray("milder");
        for (int i = 0; i < all.length(); i++) {
            JSONObject c = all.getJSONObject(i), told = new JSONObject();
            for (int k = 0; k < c.getJSONArray("told").length(); k++) told.put(c.getJSONArray("told").getString(k), 1);
            assertEquals(c.getString("name"), c.getBoolean("quiet"), Said.isMilder(c.getJSONObject("properties"), told, "home"));
        }
    }
}
