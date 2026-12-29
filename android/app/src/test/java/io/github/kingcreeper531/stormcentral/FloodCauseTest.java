package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** What Spanish readers are told of a flood's cause. The page answers to the same list: src/lib/alerting/flood-cause.test.ts. */
public class FloodCauseTest {
    @Test
    public void saysWhereTheWaterComesFrom() throws Exception {
        JSONArray all = WarningRulesTest.checks("flood-cause-checks.json").getJSONArray("lines");
        for (int i = 0; i < all.length(); i++) {
            JSONObject c = all.getJSONObject(i);
            assertEquals(c.getString("name"), c.getString("es"), FloodCause.says(c.getString("line"), c.getString("event"), c.getBoolean("considerable")));
        }
    }
}
