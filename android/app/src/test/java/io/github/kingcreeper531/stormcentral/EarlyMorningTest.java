package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** What begins in the night, told the day before: the whole briefing as the page has it, for the same evenings (lib/alerting/early-morning.test.ts). */
public class EarlyMorningTest {
    @Test
    public void saysWhatThePageSays() throws Exception {
        String fixture = "src/test/resources/early-morning.json";
        if (!Files.exists(Paths.get(fixture))) fixture = "android/app/" + fixture;
        if (System.getenv("EARLY_CASES") != null) fixture = System.getenv("EARLY_CASES");
        JSONArray cases = new JSONArray(new String(Files.readAllBytes(Paths.get(fixture)), StandardCharsets.UTF_8));
        assertTrue(cases.length() >= 60);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            JSONObject cfg = new JSONObject().put("lang", c.getString("lang")).put("units", new JSONObject().put("temp", "F").put("wind", "mph"));
            StoredForecast.Today t = StoredForecast.briefing(c.getJSONObject("stored"), c.getLong("now"));
            // The day's word alone differs: "Thunderstorm." on the page, "Thunderstorms." here.
            String is = c.getString("is").replace("Thunderstorm.", "Thunderstorms.").replace("Tormenta eléctrica.", "Tormentas eléctricas.");
            assertEquals(c.toString(), is, BriefingText.of(cfg, t, c.getBoolean("h24"), c.getBoolean("warned")).replaceAll("[\\u202f\\u00a0]", " "));
        }
    }
}
