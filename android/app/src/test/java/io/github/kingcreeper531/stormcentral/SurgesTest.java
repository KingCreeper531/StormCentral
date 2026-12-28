package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.time.Instant;
import java.util.Collection;
import java.util.Collections;

/** A storm surge that is much higher now makes a sound again. The page answers to the same list: src/lib/alerting/surge-again.test.ts. */
public class SurgesTest {
    private static final long START = IsoTime.parse("2022-09-26T21:10:00Z");

    private static JSONObject bulletin(long now, int feet) throws Exception {
        return new JSONObject().put("id", "m" + now).put("event", "Storm Surge Warning").put("messageType", "Update")
                .put("sent", Instant.ofEpochMilli(now).toString()).put("expires", Instant.ofEpochMilli(now + 8 * 3_600_000L).toString())
                .put("description", feet == 0 ? "" : "* STORM SURGE\n  - Peak Storm Surge Inundation: The potential for " + (feet - 1) + "-" + feet + " feet\n    above ground somewhere within surge prone areas")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.CON.KTBW.SS.W.1009.000000T0000Z-000000T0000Z/")));
    }

    @Test
    public void soundsWhenTheWaterIsMuchHigher() throws Exception {
        JSONArray stories = WarningRulesTest.checks("surge-again-checks.json").getJSONArray("stories");
        for (int s = 0; s < stories.length(); s++) {
            JSONObject story = stories.getJSONObject(s);
            JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
            for (int i = 0; i < story.getJSONArray("looks").length(); i++) {
                JSONArray look = story.getJSONArray("looks").getJSONArray(i);
                long now = START + Math.round(look.getDouble(0) * 3_600_000L);
                Collection<WarningRules.News> news = WarningRules.newsFor(told, levels, rang, Collections.singletonList(bulletin(now, look.getInt(1))), "home", now);
                assertEquals(story.getString("name") + ", look " + (i + 1), look.getBoolean(2), !news.isEmpty());
                for (WarningRules.News n : news) {
                    WarningRules.remember(told, levels, n);
                    Surges.rang(rang, n, now);
                }
                // Beside it, a flood goes by the floods alone.
                Floods.seen(rang, told, Collections.<JSONObject>emptyList(), true, "home", now);
            }
        }
    }

    /** Told by an earlier version of the app, which noted no heights. */
    @Test
    public void goesFromHereOnForOneToldBefore() throws Exception {
        JSONObject told = new JSONObject(), levels = new JSONObject(), rang = new JSONObject();
        for (WarningRules.News n : WarningRules.newsFor(told, levels, rang, Collections.singletonList(bulletin(START, 5)), "home", START)) WarningRules.remember(told, levels, n);
        assertEquals(0, WarningRules.newsFor(told, levels, rang, Collections.singletonList(bulletin(START + 7 * 3_600_000L, 12)), "home", START + 7 * 3_600_000L).size());
        assertEquals(1, WarningRules.newsFor(told, levels, rang, Collections.singletonList(bulletin(START + 8 * 3_600_000L, 15)), "home", START + 8 * 3_600_000L).size());
    }
}
