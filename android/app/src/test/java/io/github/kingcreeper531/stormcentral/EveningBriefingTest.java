package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

/** The whole briefing as the page has it, of the same days (lib/alerting/evening-briefing.test.ts), and what it says where the page's own sentence is missing. */
public class EveningBriefingTest {
    private static JSONArray cases() throws Exception {
        String fixture = "src/test/resources/evening-briefing.json";
        if (!Files.exists(Paths.get(fixture))) fixture = "android/app/" + fixture;
        if (System.getenv("BRIEFING_CASES") != null) fixture = System.getenv("BRIEFING_CASES");
        return new JSONArray(new String(Files.readAllBytes(Paths.get(fixture)), StandardCharsets.UTF_8));
    }

    private static String text(JSONObject c, String lang, long now) throws Exception {
        JSONObject cfg = new JSONObject().put("lang", lang).put("units", new JSONObject().put("temp", "F").put("wind", "mph"));
        return BriefingText.of(cfg, StoredForecast.briefing(c.getJSONObject("stored"), now), c.getBoolean("h24"), c.getBoolean("warned")).replaceAll("[\\u202f\\u00a0]", " ");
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
            assertEquals(c.toString(), same(c.getString("is")), same(text(c, c.getString("lang"), c.getLong("now"))));
        }
    }

    @Test
    public void promisesNothingOfANightItDoesntKnow() throws Exception {
        JSONArray cases = cases();
        for (int i = 0; i < cases.length(); i++) {
            JSONObject c = cases.getJSONObject(i);
            // Written in the other language: the day's own words, in the right one.
            boolean es = c.getString("lang").equals("es");
            String text = text(c, es ? "en" : "es", c.getLong("now"));
            JSONObject bare = new JSONObject(c.toString());
            for (Object h : bare.getJSONObject("stored").getJSONArray("hours")) ((JSONObject) h).remove("say");
            assertEquals(c.toString(), text(bare, es ? "en" : "es", c.getLong("now")), text);
            long hour = (c.getLong("now") / 1000 + c.getJSONObject("stored").getLong("utcOffsetSeconds")) % 86_400 / 3600;
            if (hour >= 17) assertTrue(text, !text.matches(".*(?:No [^.]* expected|No se espera).*"));
        }
    }

    @Test
    public void writesThePhonesHours() {
        assertEquals("Snow from 15:00, rain from 00:00, ice from 12:00 CST Wednesday.", BriefingText.in24("Snow from 3\u00a0PM, rain from midnight, ice from noon CST Wednesday."));
        assertEquals("Lluvia desde la 01:00 del jueves, nieve desde las 13:00. Posible granizo desde las 06:30.", BriefingText.in24("Lluvia desde la 1\u00a0a.m. del jueves, nieve desde la 1\u00a0p.m. Posible granizo desde las 6:30\u00a0a.m."));
        assertEquals("Lluvia desde las 05:00 CST, nieve desde las 08:00 GMT+1.", BriefingText.in24("Lluvia desde las 5\u00a0a.m. CST, nieve desde las 8\u00a0a.m. GMT+1."));
        assertEquals("Dry tonight, snow from 07:00.", BriefingText.in24("Dry tonight, snow from 07:00."));
    }
}
