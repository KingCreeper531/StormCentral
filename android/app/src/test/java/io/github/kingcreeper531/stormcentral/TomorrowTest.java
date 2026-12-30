package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** The whole briefing as the page has it, with the early hours of the next day behind it, for the same days (lib/alerting/tomorrow.test.ts). */
public class TomorrowTest {
    private static JSONArray cases() throws Exception {
        String fixture = "src/test/resources/tomorrow.json";
        if (!Files.exists(Paths.get(fixture))) fixture = "android/app/" + fixture;
        if (System.getenv("TOMORROW_CASES") != null) fixture = System.getenv("TOMORROW_CASES");
        return new JSONArray(new String(Files.readAllBytes(Paths.get(fixture)), StandardCharsets.UTF_8));
    }

    private static String text(JSONObject c, String lang) throws Exception {
        JSONObject cfg = new JSONObject().put("lang", lang).put("units", new JSONObject().put("temp", "F").put("wind", "mph"));
        return BriefingText.of(cfg, StoredForecast.briefing(c.getJSONObject("stored"), c.getLong("now")), c.getBoolean("h24"), c.getBoolean("warned")).replaceAll("[\\u202f\\u00a0]", " ");
    }

    /** The day's word alone differs: "Thunderstorm." in the page's briefing, "Thunderstorms." here. */
    private static String same(String text) {
        return text.replaceAll("^Thunderstorm(, hail)?\\.", "Thunderstorms$1.").replace("Thunderstorms, hail.", "Thunderstorms with hail.").replaceAll("^Tormenta eléctrica", "Tormentas eléctricas");
    }

    @Test
    public void saysWhatThePageSays() throws Exception {
        JSONArray cases = cases();
        assertTrue(cases.length() >= 60);
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            assertEquals(c.toString(), same(c.getString("is")), same(text(c, c.getString("lang"))));
        }
    }

    /** Written in the other language, or by an app that didn't write it yet: the day's own words alone. */
    @Test
    public void leavesOutWhatItCantRead() throws Exception {
        JSONArray cases = cases();
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            assertTrue(!text(c, c.getString("lang").equals("es") ? "en" : "es").matches(".*(Tomorrow|Mañana):.*"));
            c.getJSONObject("stored").getJSONArray("days").getJSONObject(0).remove("next");
            assertEquals(c.toString(), same(c.getString("is").replaceAll(" ?(Tomorrow|Mañana):.*$", "")), same(text(c, c.getString("lang"))));
        }
    }
}
