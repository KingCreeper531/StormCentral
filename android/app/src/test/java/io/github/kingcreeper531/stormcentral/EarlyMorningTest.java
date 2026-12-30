package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.Instant;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** What begins in the night, told in the evening: the page's cases (lib/alerting/early-morning.test.ts). */
public class EarlyMorningTest {
    private static final long HOUR = 3_600_000L;
    private static final long DAY = Instant.parse("2026-12-29T00:00:00Z").toEpochMilli();

    @Test
    public void knowsWhatThePageKnows() throws Exception {
        String fixture = "src/test/resources/early-morning.json";
        if (!Files.exists(Paths.get(fixture))) fixture = "android/app/" + fixture;
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(fixture)), StandardCharsets.UTF_8));
        assertTrue(cases.length() > 50);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            long now = DAY + (c.getInt("hour") - c.getInt("offset")) * HOUR;
            JSONArray hours = new JSONArray();
            for (int k = 0; k < c.getJSONArray("code").length(); k++) {
                hours.put(new JSONObject().put("time", Instant.ofEpochMilli(now + k * HOUR).toString()).put("code", c.getJSONArray("code").getInt(k)).put("pop", c.getJSONArray("pop").get(k)));
            }
            StoredForecast.Today t = new StoredForecast.Today();
            StoredForecast.early(t, new JSONObject().put("utcOffsetSeconds", c.getInt("offset") * 3600).put("hours", hours), now + HOUR / 3);
            JSONArray is = c.optJSONArray("is");
            assertEquals(c.toString(), is == null ? null : is.getString(0).toLowerCase(Locale.ROOT), t.early);
            if (is != null) assertEquals(c.toString(), is.getInt(1), t.earlyHour);
        }
    }

    @Test
    public void saysItInPlaceOfNoRain() {
        StoredForecast.Today t = new StoredForecast.Today();
        t.code = 3;
        t.hiC = 1;
        t.loC = -2;
        t.pop = 2;
        t.what = "rain or snow";
        JSONObject cfg = new JSONObject();
        assertTrue(BriefingText.of(cfg, t, false, false).endsWith("No rain or snow expected."));
        t.early = "freezing rain";
        t.earlyHour = 3;
        String text = BriefingText.of(cfg, t, false, false);
        assertTrue(text, text.endsWith("Freezing rain from 3 AM."));
        assertTrue(text, !text.contains("expected"));
        assertTrue(BriefingText.of(cfg, t, true, false).endsWith("Freezing rain from 03:00."));
    }
}
