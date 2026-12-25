package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;

/**
 * What a day is called, here and on the page: 47 made-up days with rain, snow, ice and thunder in them, written by
 * src/lib/day-danger.test.ts with the page's words. From the stored forecast, now and hours later, and from hours of our own.
 */
public class DayNamesTest {
    private static final long MIDNIGHT = IsoTime.parse("2026-12-25T05:00:00Z");

    private static JSONArray days() throws Exception {
        File dir = new File("").getAbsoluteFile();
        String fixture = "android/app/src/test/resources/day-names.json";
        while (dir != null && !new File(dir, fixture).exists()) dir = dir.getParentFile();
        return new JSONArray(new String(Files.readAllBytes(new File(dir, fixture).toPath()), StandardCharsets.UTF_8));
    }

    /** The first sentence: up to the high. */
    private static String name(String lang, StoredForecast.Today t) throws Exception {
        JSONObject cfg = new JSONObject().put("units", new JSONObject().put("temp", "F")).put("lang", lang);
        return BriefingText.of(cfg, t, false, false).split(" (?=High|M\u00e1xima)")[0];
    }

    /** A day of thunder alone is "Thunderstorm" on the page and "Thunderstorms" in the notification. */
    private static String same(String words) {
        return words.replace("Severe thunderstorms with hail", "Thunderstorms with hail").replaceAll("^Thunderstorm(, hail)?\\.$", "Thunderstorms$1.").replace("Thunderstorms, hail.", "Thunderstorms with hail.")
                .replaceAll("^Tormenta eléctrica", "Tormentas eléctricas").replace("Tormentas eléctricas severas", "Tormentas eléctricas").replace("Tormenta eléctrica severa", "Tormentas eléctricas");
    }

    @Test
    public void theStoredForecastHasThePagesWords() throws Exception {
        JSONArray days = days();
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            JSONObject stored = d.getJSONObject("stored");
            assertEquals("day " + i, same(d.getString("en")), same(name("en", StoredForecast.briefing(stored, d.getLong("now")))));
            assertEquals("day " + i, same(d.getString("es")), same(name("es", StoredForecast.briefing(stored, d.getLong("now")))));
            assertEquals("day " + i + ", later", same(d.getString("then")), same(name("en", StoredForecast.briefing(stored, d.getLong("later")))));
            assertEquals("day " + i + ", later", same(d.getString("entonces")), same(name("es", StoredForecast.briefing(stored, d.getLong("later")))));
        }
    }

    @Test
    public void ourOwnHoursHaveThePagesWords() throws Exception {
        JSONArray days = days();
        for (int i = 0; i < days.length(); i++) {
            JSONObject d = days.getJSONObject(i);
            JSONArray hours = d.getJSONArray("hours");
            boolean known = true;
            List<StoredForecast.Hour> left = new ArrayList<>();
            for (int j = 0; j < hours.length(); j++) {
                JSONArray h = hours.getJSONArray(j);
                known &= h.getInt(1) >= 0;
                left.add(new StoredForecast.Hour(MIDNIGHT + h.getLong(0) * 1000, h.getInt(1), h.getDouble(2), h.getDouble(3), h.getDouble(4)));
            }
            StoredForecast.Today t = new StoredForecast.Today();
            t.hiC = 12;
            // With an hour unknown, or small chances alone, the day keeps a name of its own, which isn't in here.
            StoredForecast.course(t, 99, left, -18_000, d.getLong("now"));
            // A forecast of our own names unlikely hours too: it hasn't put the sky in their place.
            if (d.optBoolean("faint")) continue;
            // Thunder or ice that only the day itself has isn't in its hours.
            if (d.optBoolean("own")) continue;
            if ((!known && t.code == 99) || (t.runs.length == 0 && d.getInt("code") > 50)) continue;
            assertEquals("day " + i, d.getInt("code"), t.code);
            assertEquals("day " + i, d.getString("what"), t.what);
            // The chance of all its hours together is the page's own sum. A forecast of our own has the largest hour's, in its notification too.
            if (d.optBoolean("sum")) continue;
            assertEquals("day " + i, same(d.getString("en")), same(name("en", t)));
        }
    }
}
