package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.List;

public class RiversTest {

    private static JSONArray checks() throws Exception {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/river-checks.json").exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/river-checks.json").toPath()), StandardCharsets.UTF_8)).getJSONArray("checks");
    }

    @Test
    public void readsTheSameRiversAsThePage() throws Exception {
        JSONArray checks = checks();
        assertTrue(checks.length() >= 15);
        for (int i = 0; i < checks.length(); i++) {
            JSONObject c = checks.getJSONObject(i);
            long now = IsoTime.parse(c.getString("now"));
            assertEquals(c.getString("about") + c.getString("description"), c.getString("en"), Rivers.lead(c, now, false));
            assertEquals(c.getString("about"), c.getString("es"), Rivers.lead(c, now, true));
        }
    }

    private static JSONObject flood(int number, String where, String level) throws Exception {
        return new JSONObject().put("id", "m" + number).put("event", "Flood Warning").put("sent", "2026-12-25T05:10:00-05:00").put("expires", "2026-12-25T17:30:00-05:00")
                .put("description", "* WHAT..." + level + " flooding is forecast.\n\n* WHERE..." + where + ".")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KPHI.FL.W.00" + number + ".000000T0000Z-000000T0000Z/")));
    }

    @Test
    public void asksForTheSoundOncePerRiver() throws Exception {
        long now = IsoTime.parse("2026-12-25T06:00:00-05:00");
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        JSONObject falls = flood(18, "Passaic River at Little Falls", "Moderate");
        JSONObject brook = flood(12, "Passaic River at Pine Brook", "Major");
        JSONObject ramapo = flood(15, "Ramapo River near Mahwah", "Minor");
        List<JSONObject> all = Arrays.asList(falls, brook, ramapo);
        WarningRules.News first = null;
        for (WarningRules.News n : WarningRules.newsFor(told, levels, all, "home", now)) {
            assertFalse(WarningRules.toldOfRiver(told, levels, n, all, now));
            if (n.props == brook) first = n;
        }
        WarningRules.remember(told, levels, first);
        for (WarningRules.News n : WarningRules.newsFor(told, levels, all, "home", now)) assertEquals(n.props == falls, WarningRules.toldOfRiver(told, levels, n, all, now));
        // One that gets worse than what was told of the river is heard again.
        JSONObject worse = new JSONObject();
        JSONObject worseLevels = new JSONObject();
        for (WarningRules.News n : WarningRules.newsFor(worse, worseLevels, all, "home", now)) if (n.props == falls) WarningRules.remember(worse, worseLevels, n);
        for (WarningRules.News n : WarningRules.newsFor(worse, worseLevels, all, "home", now)) assertFalse(WarningRules.toldOfRiver(worse, worseLevels, n, all, now));
    }

    @Test
    public void soundsWhenTheFloodMovesDownTheRiver() throws Exception {
        long now = IsoTime.parse("2026-12-25T06:00:00-05:00");
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        List<JSONObject> before = Arrays.asList(flood(18, "Passaic River at Little Falls", "Major"), flood(12, "Passaic River at Pine Brook", "Moderate"));
        for (WarningRules.News n : WarningRules.newsFor(told, levels, before, "home", now)) WarningRules.remember(told, levels, n);
        // The one told as major is minor by now; the other one gets there.
        JSONObject brook = flood(12, "Passaic River at Pine Brook", "Major");
        List<JSONObject> after = Arrays.asList(flood(18, "Passaic River at Little Falls", "Minor"), brook);
        int heard = 0;
        for (WarningRules.News n : WarningRules.newsFor(told, levels, after, "home", now)) if (n.props == brook && !WarningRules.toldOfRiver(told, levels, n, after, now)) heard++;
        assertEquals(1, heard);
    }

    @Test
    public void saysWhichRiverInTheNotification() throws Exception {
        long now = IsoTime.parse("2026-12-25T06:00:00-05:00");
        JSONObject brook = flood(12, "Passaic River at Pine Brook", "Major");
        assertEquals("Major flooding forecast: Passaic River at Pine Brook. Many buildings and roads can be under water. Until further notice. Never drive or walk through water on a road.", WarningText.body(brook, Arrays.asList(brook), now, false, false));
    }
}
