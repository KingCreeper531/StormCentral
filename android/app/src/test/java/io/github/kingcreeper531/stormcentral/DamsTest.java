package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.time.Instant;
import java.util.Collection;
import java.util.Collections;

/** When a dam that fails makes a flash flood warning sound again. The page answers to the same list: src/lib/alerting/dam-again.test.ts. */
public class DamsTest {
    private static final long START = IsoTime.parse("2020-05-19T21:00:00Z");

    @Test
    public void soundsOnceWhenADamFails() throws Exception {
        JSONArray stories = WarningRulesTest.checks("dam-again-checks.json").getJSONArray("stories");
        for (int s = 0; s < stories.length(); s++) {
            JSONObject story = stories.getJSONObject(s);
            JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
            for (int i = 0; i < story.getJSONArray("looks").length(); i++) {
                JSONArray look = story.getJSONArray("looks").getJSONArray(i);
                long now = START + Math.round(look.getDouble(0) * 3_600_000L);
                String end = Instant.ofEpochMilli(START + 12 * 3_600_000L).toString();
                JSONObject props = new JSONObject().put("id", "m" + now).put("event", "Flash Flood Warning").put("messageType", "Update")
                        .put("sent", Instant.ofEpochMilli(now).toString()).put("expires", end).put("ends", end)
                        .put("description", "HAZARD..." + look.getString(1) + "\n\nSOURCE...Radar.")
                        .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.CON.KDTX.FF.W.0003.000000T0000Z-200520T0900Z/")).put("flashFloodDamageThreat", new JSONArray().put("CONSIDERABLE")));
                Collection<WarningRules.News> news = WarningRules.newsFor(told, levels, rang, Collections.singletonList(props), "home", now);
                assertEquals(story.getString("name") + ", look " + (i + 1), look.getBoolean(2), !news.isEmpty());
                for (WarningRules.News n : news) {
                    WarningRules.remember(told, levels, n);
                    Dams.rang(rang, n, now);
                }
                // Beside it, a flood goes by the floods alone.
                Floods.seen(rang, told, Collections.<JSONObject>emptyList(), true, "home", now);
            }
        }
    }
}
