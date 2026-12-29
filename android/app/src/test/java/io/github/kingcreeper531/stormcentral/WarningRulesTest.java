package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.TreeSet;
import java.util.regex.Pattern;

/** Android's rules for telling about warnings, on the same list the page's tests run (src/lib/alerting/engine.test.ts). */
public class WarningRulesTest {

    private final TimeZone machine = TimeZone.getDefault();

    /** A phone on the place's own time, as most are. */
    @Before
    public void phoneThere() {
        TimeZone.setDefault(TimeZone.getTimeZone("America/Chicago"));
    }

    @After
    public void machineAgain() {
        TimeZone.setDefault(machine);
    }

    private static final long MINUTE = 60_000L;
    private static final long HOUR = 60 * MINUTE;

    private static JSONObject checks() throws IOException, JSONException {
        return checks("warning-checks.json");
    }

    /** One of the files the page's own tests answer to as well. */
    static JSONObject checks(String name) throws IOException, JSONException {
        return new JSONObject(source("src/lib/alerting/" + name));
    }

    /** A file of the page's, by its path in the repository. */
    static String source(String path) throws IOException {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, path).exists()) dir = dir.getParentFile();
        return new String(Files.readAllBytes(new File(dir, path).toPath()), StandardCharsets.UTF_8);
    }

    /** The page's briefing answers to the same list: src/lib/alerting/no-dry.test.ts. */
    @Test
    public void promisesNoDryDayUnderAWarningOfRainOrSnow() throws Exception {
        JSONObject file = checks("no-dry-checks.json");
        JSONArray alerts = file.getJSONArray("alerts");
        for (int i = 0; i < alerts.length(); i++) {
            JSONObject a = alerts.getJSONObject(i);
            JSONObject props = new JSONObject().put("event", a.getString("event")).put("onset", a.get("onset")).put("ends", file.getString("ends"));
            assertEquals(a.toString(), a.getBoolean("noDry"), WarningRules.noDry(props, IsoTime.parse(a.optString("now", file.getString("now"))), a.optLong("offset", -18_000) * 1000));
        }
    }

    @Test
    public void readsFromTheWordsWhetherItsAnEmergency() throws Exception {
        JSONArray texts = checks("emergency-checks.json").getJSONArray("texts");
        for (int i = 0; i < texts.length(); i++) {
            JSONObject t = texts.getJSONObject(i), parameters = new JSONObject();
            if (t.has("NWSheadline")) parameters.put("NWSheadline", new JSONArray().put(t.getString("NWSheadline")));
            JSONObject props = new JSONObject().put("event", t.getString("event")).put("description", t.optString("description")).put("parameters", parameters);
            assertEquals(t.toString(), t.getString("is").equals("tornado"), WarningRules.tornadoEmergency(props));
            assertEquals(t.toString(), t.getString("is").equals("flood"), WarningRules.floodEmergency(props));
        }
    }

    /** The names of the messages told about at a place. As AlertsWorker does it: ask what's news, show it, note it. */
    private static List<String> check(JSONObject story, JSONObject told, JSONObject levels, JSONArray listed, String place, long now) throws JSONException {
        JSONObject messages = story.getJSONObject("messages");
        JSONObject settings = new JSONObject().put("level", story.optString("level", "warnings"));
        List<JSONObject> alerts = new ArrayList<>();
        for (int i = 0; listed != null && i < listed.length(); i++) {
            JSONObject message = messages.getJSONObject(listed.getString(i));
            if (WarningRules.inEffect(message, now) && WarningRules.wanted(message, settings)) alerts.add(message);
        }
        List<String> names = new ArrayList<>();
        for (WarningRules.News n : WarningRules.newsFor(told, levels, alerts, place, now)) {
            for (int i = 0; i < listed.length(); i++) if (messages.getJSONObject(listed.getString(i)) == n.props) names.add(listed.getString(i));
            WarningRules.remember(told, levels, n);
        }
        WarningRules.forget(told, levels, now);
        return names;
    }

    @Test
    public void tellsAboutTheSameWarningsAsThePage() throws Exception {
        JSONObject file = checks();
        int stories = 0;
        for (String kind : new String[] {"real", "made"}) {
            JSONArray list = file.getJSONArray(kind);
            for (int s = 0; s < list.length(); s++, stories++) {
                JSONObject story = list.getJSONObject(s);
                JSONObject noted = story.optJSONObject("noted");
                JSONObject told = noted == null ? new JSONObject() : noted.getJSONObject("ends");
                JSONObject levels = noted == null ? new JSONObject() : noted.getJSONObject("levels");
                JSONArray checks = story.getJSONArray("checks");
                for (int c = 0; c < checks.length(); c++) {
                    JSONObject check = checks.getJSONObject(c);
                    for (String place : new String[] {"home", "cabin"}) {
                        String when = story.getString("name") + ", " + place + ", " + check.getString("at");
                        JSONArray listed = check.getJSONObject("places").optJSONArray(place);
                        JSONArray tells = check.getJSONObject("tells").optJSONArray(place);
                        List<String> expected = new ArrayList<>();
                        for (int i = 0; tells != null && i < tells.length(); i++) expected.add(tells.getString(i));
                        long at = IsoTime.parse(check.getString("at"));
                        for (String name : expected) {
                            String says = story.optJSONObject("says") == null ? null : story.getJSONObject("says").optString(name, null);
                            String body = WarningText.body(story.getJSONObject("messages").getJSONObject(name), new ArrayList<JSONObject>(), at, PlaceClock.written(WarningRules.endText(story.getJSONObject("messages").getJSONObject(name))), false, false);
                            JSONObject called = story.optJSONObject("called");
                            if (called != null && called.has(name)) assertEquals(when, called.getString(name), WarningText.event(story.getJSONObject("messages").getJSONObject(name)));
                            if (says != null) assertTrue(when + ": " + body, body.matches("^" + Pattern.quote(says) + (says.isEmpty() ? "" : " ") + "(Until|From) .*") || body.matches("^(Take cover now|Move to higher ground now|Stay inside\\. Don't drive)\\. (.* around .*\\. )?Until .*? [AP]M\\." + (says.isEmpty() ? "" : " " + Pattern.quote(says)) + ".*"));
                        }
                        // What it says about the place's other warning, after the times and what makes this one dangerous.
                        JSONObject adds = check.optJSONObject("adds") == null ? null : check.getJSONObject("adds").optJSONObject(place);
                        List<JSONObject> all = new ArrayList<>();
                        for (int i = 0; listed != null && i < listed.length(); i++) all.add(story.getJSONObject("messages").getJSONObject(listed.getString(i)));
                        for (int i = 0; listed != null && i < listed.length(); i++) {
                            String body = WarningText.body(all.get(i), all, at, PlaceClock.written(WarningRules.endText(all.get(i))), false, false);
                            String says = adds == null ? "" : adds.optString(listed.getString(i), "");
                            if (says.isEmpty()) assertFalse(when + ": " + body, body.contains("also in effect"));
                            else {
                                // Where to shelter stands first, the other warning's name after the times.
                                String[] adding = says.split("(?<=in effect\\.) ", 2);
                                assertTrue(when + ": " + body, body.matches("(?s)(Take cover now\\. )?" + Pattern.quote(adding[1]) + " Until [0-9:]+ [AP]M\\..* " + Pattern.quote(adding[0]) + "( .*)?"));
                            }
                        }
                        assertEquals(when, expected, check(story, told, levels, listed, place, at));
                        assertEquals(when + ", a minute later", new ArrayList<String>(), check(story, told, levels, listed, place, at + MINUTE));
                    }
                }
            }
        }
        assertTrue("only " + stories + " stories", stories > 10);
    }

    /** As emergencyIn in src/lib/alerts.test.ts. */
    @Test
    public void tellsADeclaredEmergencyFromOneThatIsNamedOrMayStillCome() throws Exception {
        for (String kind : new String[] {"TORNADO", "FLASH FLOOD"}) {
            String event = kind.equals("TORNADO") ? "Tornado Warning" : "Flash Flood Warning";
            String tag = kind.equals("TORNADO") ? "tornadoDamageThreat" : "flashFloodDamageThreat";
            for (String says : new String[] {"A %s\nEMERGENCY may be issued.", "A %s emergency will be issued if breach is imminent.", "a %s emergency might be declared", "a %s emergency could be needed", "a %s emergency would follow", "may need a %s Emergency to\nfollow up", "Heavy rain."}) {
                JSONObject props = new JSONObject().put("event", event).put("description", String.format(says, kind));
                assertEquals(says, 0, WarningRules.dangerLevel(props), 0);
                assertEquals(says, event, WarningText.event(props));
                props.put("parameters", new JSONObject().put(tag, new JSONArray().put("CATASTROPHIC")));
                assertEquals(says + " Tagged.", 3, WarningRules.dangerLevel(props), 0);
            }
            for (String says : new String[] {"Notably, a %s emergency remains in effect for Jackson County", "A %s EMERGENCY REMAINS IN EFFECT UNTIL 445 PM CDT", "%s EMERGENCY CONTINUES FOR NORMAN", "a %s emergency mayhem", "The %s emergency will remain in effect until 6 PM", "The %s emergency will\ncontinue", "The %s emergency will be extended", "A %s emergency may be issued. The %s emergency goes on."}) {
                assertEquals(says, WarningRules.NAMED_ONLY, WarningRules.dangerLevel(new JSONObject().put("event", event).put("description", says.replace("%s", kind))), 0);
            }
            for (String says : new String[] {"...%s EMERGENCY FOR ROSWELL...", "This is a %s\nEMERGENCY for Roswell", "At 605 PM EDT, %s EMERGENCY FOR SOUTH SHORE AREA."}) {
                assertEquals(says, 3, WarningRules.dangerLevel(new JSONObject().put("event", event).put("description", says.replace("%s", kind))), 0);
            }
            JSONObject over = new JSONObject().put("event", event).put("description", String.format("...%s EMERGENCY FOR HAYWOOD COUNTY HAS ENDED...", kind));
            assertEquals(0, WarningRules.dangerLevel(over), 0);
            JSONObject headline = new JSONObject().put("event", event).put("description", "").put("parameters", new JSONObject().put("NWSheadline", new JSONArray().put(kind + " EMERGENCY FOR ROSWELL")));
            assertEquals(3, WarningRules.dangerLevel(headline), 0);
        }
    }

    @Test
    public void staysNewsUntilItWasShown() throws Exception {
        JSONObject messages = checks().getJSONArray("real").getJSONObject(0).getJSONObject("messages");
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        long now = IsoTime.parse("2026-05-18T21:46:00Z");
        List<JSONObject> first = new ArrayList<>();
        first.add(messages.getJSONObject("new"));
        assertEquals(1, WarningRules.newsFor(told, levels, first, "home", now).size());
        for (WarningRules.News n : WarningRules.newsFor(told, levels, first, "home", now)) WarningRules.remember(told, levels, n);
        assertEquals(0, WarningRules.newsFor(told, levels, first, "home", now).size());
        // Told about before, and Android refused to show that it got worse.
        List<JSONObject> worse = new ArrayList<>();
        worse.add(messages.getJSONObject("emergency"));
        assertEquals(1, WarningRules.newsFor(told, levels, worse, "home", now).size());
        assertEquals(1, WarningRules.newsFor(told, levels, worse, "home", now).size());
    }

    /** With no-end.test.ts, on the same messages. */
    @Test
    public void saysNoEndOfAWarningUntilFurtherNotice() throws Exception {
        JSONObject ian = checks().getJSONArray("real").getJSONObject(1).getJSONObject("messages");
        JSONObject hurricane = ian.getJSONObject("hurricane");
        long now = IsoTime.parse("2022-09-27T21:28:00Z");
        long ranOut = IsoTime.parse(hurricane.getString("expires"));
        for (String ends : new String[] {null, hurricane.getString("expires")}) {
            JSONObject sent = new JSONObject(hurricane.toString()).put("ends", ends == null ? JSONObject.NULL : ends);
            assertTrue(WarningRules.openEnded(sent));
            assertTrue(WarningRules.inEffect(sent, ranOut + HOUR));
            assertTrue(WarningText.body(sent, new ArrayList<JSONObject>(), now, PlaceClock.written(WarningRules.endText(sent)), false, false).startsWith("Do what officials tell you. Until further notice. "));
            assertTrue(WarningText.body(sent, new ArrayList<JSONObject>(), now, PlaceClock.written(WarningRules.endText(sent)), true, false).equals("Haz lo que digan las autoridades. Hasta nuevo aviso."));
        }
        assertFalse(WarningRules.openEnded(new JSONObject(hurricane.toString()).put("ends", hurricane.getString("expires")).put("parameters", new JSONObject())));
        assertFalse(WarningRules.openEnded(checks().getJSONArray("real").getJSONObject(0).getJSONObject("messages").getJSONObject("new")));

        // Gone from the list while its message still runs: taken back. After that the next bulletin is only late, for six hours.
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        List<JSONObject> here = new ArrayList<>();
        here.add(hurricane);
        for (WarningRules.News n : WarningRules.newsFor(told, levels, here, "home", now)) WarningRules.remember(told, levels, n);
        JSONObject runs = new JSONObject();
        WarningRules.noteRuns(runs, told, here, "home", now);
        List<JSONObject> none = new ArrayList<>();
        assertEquals("taken back", 1, count(WarningRules.sinceTold(told, levels, none, "home", ranOut - HOUR, runs, ranOut - HOUR)));
        assertEquals("late", 0, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + HOUR, runs, ranOut + HOUR)));
        assertEquals("late", 0, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + 5 * HOUR, runs, ranOut + 5 * HOUR)));
        assertEquals("over", 1, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + 7 * HOUR, runs, ranOut + 7 * HOUR)));
    }

    /** Of the event itself: each message is noted too. */
    private static int count(List<WarningRules.News> since) {
        int n = 0;
        for (WarningRules.News x : since) if (x.event.equals("2022.KTBW.HU.W.1009")) n++;
        return n;
    }

    /** As taken-back.test.ts, the way AlertsWorker does it: tell, note how long the messages run, take down what's gone for good. */
    @Test
    public void showsNoWarningThatWasTakenBack() throws Exception {
        JSONArray stories = checks("taken-back-checks.json").getJSONArray("stories");
        for (int s = 0; s < stories.length(); s++) {
            JSONObject story = stories.getJSONObject(s), messages = story.getJSONObject("messages");
            JSONObject told = new JSONObject(), levels = new JSONObject(), missing = new JSONObject(), runs = new JSONObject(), down = new JSONObject(), spots = new JSONObject();
            int sounds = 0;
            Set<String> shown = new HashSet<>();
            List<String> screen = new ArrayList<>();
            JSONArray checks = story.getJSONArray("checks");
            for (int c = 0; c < checks.length(); c++) {
                JSONObject check = checks.getJSONObject(c);
                long at = IsoTime.parse(check.getString("at"));
                long behind = check.has("list") ? at - IsoTime.parse(check.getString("list")) : 0, slow = check.optLong("slow", 0) * MINUTE;
                for (long real : new long[] {at, at + MINUTE}) {
                    long now = real - slow, listAt = real - behind;
                    List<JSONObject> listed = new ArrayList<>();
                    for (int i = 0; i < check.getJSONArray("listed").length(); i++) listed.add(messages.getJSONObject(check.getJSONArray("listed").getString(i)));
                    for (WarningRules.News n : WarningRules.newsFor(told, levels, listed, "home", now)) {
                        if (WarningRules.wasTakenDown(down, n.event, "here", listAt)) continue;
                        WarningRules.remember(told, levels, n);
                        spots.put(n.event + "@home", "here");
                        sounds++;
                        screen.add(n.event.substring(5));
                    }
                    WarningRules.noteRuns(runs, told, listed, "home", now);
                    for (WarningRules.News n : WarningRules.sinceTold(told, levels, listed, "home", now, runs, real)) {
                        if (!n.gone) WarningRules.stillListed(missing, n.event, "home", listAt);
                        if (n.gone && !WarningRules.goneForGood(missing, n.event, "home", listAt)) continue;
                        if (n.props != null) continue;
                        if (n.event.length() > 5) screen.remove(n.event.substring(5));
                        if (n.gone) down.put(n.event + "@here", missing.getLong(n.event + "@home"));
                        WarningRules.untell(told, levels, spots, n, "here", "home", new HashMap<String, double[]>(), now);
                    }
                }
                List<String> showing = new ArrayList<>();
                for (int i = 0; i < check.getJSONArray("showing").length(); i++) showing.add(check.getJSONArray("showing").getString(i));
                assertEquals(story.getString("name") + ", " + check.getString("at"), showing, screen);
                shown.addAll(showing);
            }
            assertEquals(story.getString("name") + ", sounds", shown.size(), sounds);
        }
    }

    /** A list that didn't come never gets here (AlertsWorker.update has one); NONE: cut short, or a message in it can't be read. */
    @Test
    public void takesNothingDownByAListThatIsntGood() throws Exception {
        JSONArray stories = checks("taken-back-checks.json").getJSONArray("stories");
        JSONObject flood = null;
        for (int i = 0; i < stories.length(); i++) if (stories.getJSONObject(i).getString("name").contains("ten and a half hours before its end")) flood = stories.getJSONObject(i).getJSONObject("messages").getJSONObject("last");
        long start = IsoTime.parse("2026-12-25T15:20:00Z"), none = IsoTime.NONE;
        assertFalse("cut short", goes(flood, start, none, none, none));
        assertFalse("one good list", goes(flood, start, start + MINUTE, none));
        assertFalse("the same list twice", goes(flood, start, start + MINUTE, start + MINUTE));
        assertFalse("from before the one that had it", goes(flood, start, start - 10 * MINUTE, start - 5 * MINUTE));
        assertTrue("two good ones", goes(flood, start, start + MINUTE, start + 2 * MINUTE));
    }

    /** Whether a warning that was listed at {@code start} is taken down by lists of these times that lack it. */
    private static boolean goes(JSONObject message, long start, long... lists) throws Exception {
        JSONObject told = new JSONObject(), levels = new JSONObject(), missing = new JSONObject(), runs = new JSONObject();
        List<JSONObject> here = Collections.singletonList(message), nothing = new ArrayList<>();
        for (WarningRules.News n : WarningRules.newsFor(told, levels, here, "home", start)) WarningRules.remember(told, levels, n);
        WarningRules.noteRuns(runs, told, here, "home", start);
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, here, "home", start, runs, start)) WarningRules.stillListed(missing, n.event, "home", start);
        for (int i = 0; i < lists.length; i++) {
            long now = start + (i + 1) * MINUTE;
            for (WarningRules.News n : WarningRules.sinceTold(told, levels, nothing, "home", now, runs, now)) {
                if (n.event.contains(".FL.W.") && n.gone && WarningRules.goneForGood(missing, n.event, "home", lists[i])) return true;
            }
        }
        return false;
    }

    @Test
    public void forgetsTwoDaysAfterTheEnd() throws Exception {
        long end = IsoTime.parse("2026-05-18T22:30:00Z");
        JSONObject told = new JSONObject().put("2026.KOAX.TO.W.0029@home", end);
        JSONObject levels = new JSONObject().put("2026.KOAX.TO.W.0029@home", 3);
        WarningRules.forget(told, levels, end + 47 * HOUR);
        assertTrue(told.has("2026.KOAX.TO.W.0029@home") && levels.has("2026.KOAX.TO.W.0029@home"));
        WarningRules.forget(told, levels, end + 49 * HOUR);
        assertFalse(told.keys().hasNext() || levels.keys().hasNext());
    }

    @Test
    public void keepsTheWidgetsWarningOnAPhoneWithAFastClock() throws Exception {
        long until = IsoTime.parse("2026-05-18T22:30:00Z");
        JSONObject alert = new JSONObject().put("event", "Tornado Warning").put("fast", 2 * HOUR);
        assertTrue(WarningRules.widgetNow(alert, until - HOUR / 2 + 2 * HOUR) < until);
        assertTrue(WarningRules.widgetNow(alert, until + 2 * HOUR) >= until);
        // Never the other way, nor for one written before there was such a thing.
        assertEquals(until, WarningRules.widgetNow(new JSONObject().put("fast", -HOUR), until));
        assertEquals(until, WarningRules.widgetNow(new JSONObject(), until));
        assertEquals(until, WarningRules.widgetNow(null, until));
    }

    @Test
    public void followsTheSettings() throws Exception {
        JSONObject watch = new JSONObject().put("event", "Tornado Watch");
        JSONObject warning = new JSONObject().put("event", "Tornado Warning");
        JSONObject some = new JSONObject().put("level", "warnings");
        assertFalse(WarningRules.wanted(watch, some));
        assertTrue(WarningRules.wanted(warning, some));
        assertTrue(WarningRules.wanted(watch, new JSONObject().put("level", "all")));
        assertFalse(WarningRules.wanted(warning, new JSONObject().put("categories", new JSONObject().put("tornado", false))));
    }

    /** The page has the same answers (src/lib/same-spot.test.ts). */
    @Test
    public void takesNoTwoCountriesForOnePlace() {
        double[] ny = {43.0945, -79.0567};
        double[] ontario = {43.1001, -79.0657};
        assertFalse(WarningRules.isSameSpot(ny[0], ny[1], "US", ontario[0], ontario[1], "CA"));
        assertFalse(WarningRules.isSameSpot(ny[0], ny[1], "US", ny[0], ny[1], "CA"));
        assertTrue(WarningRules.isSameSpot(ny[0], ny[1], "US", ontario[0], ontario[1], "US"));
        assertFalse(WarningRules.isSameSpot(ny[0], ny[1], "", ontario[0], ontario[1], "CA"));
        assertTrue(WarningRules.isSameSpot(ny[0], ny[1], "", ny[0] + 0.002, ny[1], "US"));
        assertFalse(WarningRules.isSameSpot(ny[0], ny[1], "US", ny[0] + 0.01, ny[1], "US"));
    }

    /** The selected place was told of a warning, and is saved then. */
    @Test
    public void tellsNothingTwiceWhenThePlaceIsSaved() throws Exception {
        JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("id", "t").put("sent", "2026-05-20T15:50:00-05:00").put("expires", "2026-05-20T16:45:00-05:00");
        List<JSONObject> listed = Collections.singletonList(tornado);
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        JSONObject spots = new JSONObject();
        for (WarningRules.News n : WarningRules.newsFor(told, levels, listed, "current", now)) {
            WarningRules.remember(told, levels, n);
            spots.put(n.event + "@current", "35.22,-97.44");
        }
        Map<String, double[]> alone = new HashMap<>();
        Map<String, double[]> both = new HashMap<>();
        both.put("current", new double[] {35.22, -97.44});
        both.put("work", new double[] {35.22, -97.442});
        // Another place at the same spot that is told about itself takes nothing from it.
        WarningRules.takeOver(told, levels, spots, "work", 35.22, -97.442, both, now);
        assertEquals(1, WarningRules.newsFor(told, levels, listed, "work", now).size());
        WarningRules.takeOver(told, levels, spots, "saved", 35.22, -97.44, alone, now);
        assertEquals(0, WarningRules.newsFor(told, levels, listed, "saved", now).size());
        assertEquals("35.22,-97.44", WarningRules.spotTold(spots, "t", "saved", "elsewhere"));
        // Told a kilometre away, over the county line.
        WarningRules.takeOver(told, levels, new JSONObject().put("t@current", "35.230,-97.440"), "home", 35.22, -97.44, alone, now);
        // Told 45 km away: home wasn't told, though My location is there now. Nor by a note without its spot.
        JSONObject far = new JSONObject().put("t@current", "35.610,-97.600");
        WarningRules.takeOver(told, levels, far, "home", 35.22, -97.44, alone, now);
        WarningRules.takeOver(told, levels, new JSONObject(), "home", 35.22, -97.44, alone, now);
        assertEquals(1, WarningRules.newsFor(told, levels, listed, "home", now).size());
        // Taken off the list again.
        told.remove("t@current");
        WarningRules.takeOver(told, levels, spots, "current", 35.22, -97.44, alone, now);
        assertEquals(0, WarningRules.newsFor(told, levels, listed, "current", now).size());
        // It got worse.
        tornado.put("parameters", new JSONObject().put("tornadoDamageThreat", new JSONArray().put("CATASTROPHIC")));
        assertEquals(1, WarningRules.newsFor(told, levels, listed, "saved", now).size());
    }

    /** As the page's own first words, by the tags too (src/lib/own-advice.test.ts). */
    @Test
    public void saysInSpanishWhatToDoByItsTags() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        String[][] cases = {
                {"Severe Thunderstorm Warning", "thunderstormDamageThreat", "DESTRUCTIVE", "Refúgiate ahora."},
                {"Severe Thunderstorm Warning", "thunderstormDamageThreat", "CONSIDERABLE", "Entra a un edificio ahora."},
                {"Severe Thunderstorm Warning", "flashFloodDamageThreat", "CATASTROPHIC", "Ve a un terreno más alto ahora."},
                {"Flash Flood Warning", "flashFloodDamageThreat", "CATASTROPHIC", "Ve a un terreno más alto ahora."},
                {"Flash Flood Warning", "flashFloodDamageThreat", "CONSIDERABLE", "Ve a un terreno más alto ahora."},
                {"Tornado Warning", "tornadoDamageThreat", "CATASTROPHIC", "Refúgiate ahora."},
                {"Tornado Warning", "tornadoDamageThreat", "CONSIDERABLE", "Refúgiate ahora."},
        };
        for (String[] c : cases) {
            JSONObject props = new JSONObject().put("event", c[0]).put("headline", "For Cleveland County").put("expires", "2026-05-20T16:45:00-05:00")
                    .put("parameters", new JSONObject().put(c[1], new org.json.JSONArray().put(c[2])));
            String says = WarningText.body(props, new ArrayList<JSONObject>(), now, PlaceClock.written(WarningRules.endText(props)), true, false);
            assertTrue(c[0] + " " + c[2] + ": " + says, says.startsWith(c[3]) || says.endsWith(c[3]));
        }
        JSONObject pds = new JSONObject().put("event", "Severe Thunderstorm Warning").put("description", "THIS IS A PARTICULARLY DANGEROUS SITUATION. SEEK SHELTER NOW!").put("expires", "2026-05-20T16:45:00-05:00");
        String says = WarningText.body(pds, new ArrayList<JSONObject>(), now, PlaceClock.written(WarningRules.endText(pds)), true, false);
        assertTrue(says, says.startsWith("Refúgiate ahora."));
    }

    /** As the page words them (src/lib/alerting/engine.test.ts). */
    @Test
    public void asksWhetherTheExampleIsTheirPlace() throws Exception {
        JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("headline", "For Cleveland County").put("expires", "2026-05-20T16:45:00-05:00");
        JSONObject flood = new JSONObject(tornado.toString()).put("event", "Flash Flood Warning");
        JSONObject wind = new JSONObject(tornado.toString()).put("event", "High Wind Warning");
        List<JSONObject> none = new ArrayList<>();
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        String asks = "For Cleveland County. Is this your place? Say where you are.";
        assertEquals("Until 4:45 PM. If you're there: take cover now. " + asks, WarningText.body(tornado, none, now, PlaceClock.written(WarningRules.endText(tornado)), false, false, true, ""));
        assertEquals("Hasta las 4:45 p. m. Si estás ahí: refúgiate ahora. ¿Es este tu lugar? Di dónde estás.", WarningText.body(tornado, none, now, PlaceClock.written(WarningRules.endText(tornado)), true, false, true, ""));
        assertEquals("Until 4:45 PM. If you're there: move to higher ground now. " + asks, WarningText.body(flood, none, now, PlaceClock.written(WarningRules.endText(flood)), false, false, true, ""));
        assertEquals("Until 4:45 PM. " + asks, WarningText.body(wind, none, now, PlaceClock.written(WarningRules.endText(wind)), false, false, true, ""));
        List<JSONObject> both = new ArrayList<>();
        both.add(tornado);
        both.add(flood);
        assertFalse(WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), false, false, true, "").contains("If you're there"));
        assertEquals("Take cover now. Until 4:45 PM. For Cleveland County", WarningText.body(tornado, none, now, PlaceClock.written(WarningRules.endText(tornado)), false, false));
    }

    /** A phone in New York, a place in Oklahoma, where it's an hour earlier. */
    @Test
    public void saysTheTimeAtThePlace() throws Exception {
        TimeZone phone = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
        try {
            JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("headline", "A tornado is heading for the lake")
                    .put("expires", "2026-12-22T18:45:00-06:00").put("ends", "2026-12-22T18:45:00-06:00");
            PlaceClock norman = PlaceClock.at(35.22, -97.44);
            List<JSONObject> none = new ArrayList<>();
            long now = IsoTime.parse("2026-12-22T18:14:00-06:00");
            String rest = "A tornado is heading for the lake";
            assertEquals("Take cover now. Until 6:45 PM CST. " + rest, WarningText.body(tornado, none, now, norman, false, false));
            assertEquals("Refúgiate ahora. Hasta las 18:45 CST.", WarningText.body(tornado, none, now, norman, true, true));
            // After midnight at the phone, still the same day at the place.
            tornado.put("ends", "2026-12-22T23:30:00-06:00");
            assertEquals("Take cover now. Until 11:30 PM CST. " + rest, WarningText.body(tornado, none, IsoTime.parse("2026-12-22T22:50:00-06:00"), norman, false, false));
            // One sent ahead of time.
            tornado.put("onset", "2026-12-23T06:00:00-06:00").put("ends", "2026-12-23T18:00:00-06:00");
            assertEquals("From Wed 6 AM CST until 6 PM CST. " + rest, WarningText.body(tornado, none, now, norman, false, false));
            // Midnight goes by the day that ends with it.
            tornado.put("onset", "2026-12-23T06:00:00-06:00").put("ends", "2026-12-24T00:00:00-06:00");
            assertEquals("From Wed 6 AM CST until midnight CST. " + rest, WarningText.body(tornado, none, now, norman, false, false));
            tornado.remove("onset");
            assertEquals("Take cover now. Until midnight Wednesday CST. " + rest, WarningText.body(tornado, none, now, norman, false, false));
            assertEquals("Refúgiate ahora. Hasta la medianoche del miércoles CST.", WarningText.body(tornado, none, now, norman, true, true));
            // "Hasta el mar" is as far as the sea.
            tornado.put("ends", "2026-12-29T18:00:00-06:00");
            assertEquals("Refúgiate ahora. Hasta el martes a las 18:00 CST.", WarningText.body(tornado, none, IsoTime.parse("2026-12-28T12:00:00-06:00"), norman, true, true));
            tornado.put("ends", "2026-12-23T00:00:00-06:00");
            assertEquals("Take cover now. Until midnight tonight CST. " + rest, WarningText.body(tornado, none, now, norman, false, false));
            // Where the place's clock isn't known: by the phone's.
            tornado.remove("onset");
            tornado.put("ends", "2026-12-23T00:45:00Z");
            assertEquals("Take cover now. Until 7:45 PM. " + rest, WarningText.body(tornado, none, now, PlaceClock.at(44.35, -100.37), false, false));
        } finally {
            TimeZone.setDefault(phone);
        }
    }

    @Test
    public void namesWhatThePageDoes() throws Exception {
        JSONObject emergency = new JSONObject().put("event", "Tornado Warning").put("parameters", new JSONObject()
                .put("tornadoDamageThreat", new JSONArray("[\"CATASTROPHIC\"]")).put("tornadoDetection", new JSONArray("[\"OBSERVED\"]")));
        assertEquals("Tornado Emergency", WarningText.event(emergency));
        assertEquals("Tornado observed.", WarningText.says(emergency, false));
        assertEquals("Tornado observado.", WarningText.says(emergency, true));
        // As on the page: an emergency of floods names a flood alert, in another one it stays among what makes it dangerous.
        JSONObject flood = new JSONObject().put("event", "Flash Flood Warning").put("description", "This is a FLASH FLOOD EMERGENCY for Norman.");
        assertEquals("Flash Flood Emergency", WarningText.event(flood));
        assertEquals("", WarningText.says(flood, false));
        flood.put("event", "Hurricane Local Statement");
        assertEquals("Hurricane Local Statement", WarningText.event(flood));
        // Its words speak of another warning's. The weather service's own tag counts in any.
        assertEquals("", WarningText.says(flood, false));
        flood.put("parameters", new JSONObject().put("flashFloodDamageThreat", new JSONArray("[\"CATASTROPHIC\"]")));
        assertEquals("Hurricane Local Statement", WarningText.event(flood));
        assertEquals("Flash flood emergency.", WarningText.says(flood, false));
        // A tornado warning can carry this tag too, where it says nothing.
        JSONObject radar = new JSONObject().put("event", "Tornado Warning").put("parameters", new JSONObject().put("tornadoDetection", new JSONArray("[\"POSSIBLE\"]")));
        assertEquals("", WarningText.says(radar, false));
        assertEquals(0, WarningRules.dangerLevel(radar), 0);
    }

    /** As slabLevel in warning-advice.ts: warning-advice.test.ts has the same names. */
    @Test
    public void knowsWhatLeadsThePage() throws Exception {
        for (String event : new String[] {"Tornado Warning", "Extreme Wind Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Special Marine Warning", "Snow Squall Warning", "Dust Storm Warning", "Tsunami Warning", "Storm Surge Warning", "Hurricane Warning", "Typhoon Warning", "Evacuation Immediate", "Shelter In Place Warning", "Civil Danger Warning", "Fire Warning"})
            assertTrue(event, WarningRules.leads(new JSONObject().put("event", event)));
        for (String event : new String[] {"Tornado Watch", "Flood Watch", "Flash Flood Statement", "Flood Warning", "Flood Advisory", "Winter Storm Warning", "Tropical Storm Warning", "Hurricane Force Wind Warning", "Red Flag Warning", "High Wind Warning", "Extreme Heat Warning", "Special Weather Statement", ""})
            assertFalse(event, WarningRules.leads(new JSONObject().put("event", event)));
        for (String event : new String[] {"Tornado Watch", "Severe Thunderstorm Watch"}) assertTrue(event, WarningRules.watches(new JSONObject().put("event", event)));
        for (String event : new String[] {"Flood Watch", "Tornado Warning", "Winter Storm Watch"}) assertFalse(event, WarningRules.watches(new JSONObject().put("event", event)));
        assertTrue(WarningRules.leads(new JSONObject().put("event", "Flash Flood Statement").put("description", "This is a FLASH FLOOD EMERGENCY for Norman.")));
        assertFalse(WarningRules.leads(new JSONObject().put("event", "Tornado Watch").put("description", "This is a PARTICULARLY DANGEROUS SITUATION.")));
    }

    /** As on the page (engine.test.ts). */
    @Test
    public void saysTheOtherWarningInSpanish() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("ends", "2026-05-20T16:45:00-05:00");
        JSONObject flood = new JSONObject().put("event", "Flash Flood Warning").put("ends", "2026-05-20T18:45:00-05:00").put("description", "This is a FLASH FLOOD EMERGENCY for Norman.");
        List<JSONObject> both = new ArrayList<>();
        both.add(tornado);
        both.add(flood);
        assertEquals("Refúgiate ahora. Piso más bajo que siga seco, lejos de ventanas. Hasta las 4:45 p. m. También vigente: Emergencia de inundaciones repentinas.", WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), true, false));
        assertEquals("Refúgiate en el piso más bajo que siga seco. Hasta las 6:45 p. m. También vigente: Aviso de tornado.", WarningText.body(flood, both, now, PlaceClock.written(WarningRules.endText(flood)), true, false));
        tornado.put("description", "This is a TORNADO EMERGENCY for Norman.");
        flood.put("description", "");
        assertEquals("Refúgiate ahora. Piso más bajo que siga seco, lejos de ventanas. Hasta las 4:45 p. m. También vigente: Aviso de inundaciones repentinas.", WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), true, false));
        assertEquals("Refúgiate en el piso más bajo que siga seco. Hasta las 6:45 p. m. También vigente: Emergencia de tornado.", WarningText.body(flood, both, now, PlaceClock.written(WarningRules.endText(flood)), true, false));
        // Tagged as one, another kind of alert counts, a watch never does (as slabLevel and warningKind on the page).
        flood.put("event", "Hurricane Local Statement").put("parameters", new JSONObject().put("flashFloodDamageThreat", new JSONArray("[\"CATASTROPHIC\"]")));
        assertTrue(WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), false, false).endsWith("Flash Flood Emergency also in effect."));
        flood.put("event", "Flash Flood Watch");
        assertFalse(WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), false, false).contains("also in effect"));
        // The sea coming in is water too. Its own notification sends nobody away into a tornado.
        flood.put("event", "Storm Surge Warning").remove("parameters");
        assertTrue(WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), false, false).startsWith("Take cover now. Lowest floor that stays dry, away from windows. Until 4:45 PM. Storm Surge Warning also in effect."));
        assertTrue(WarningText.body(tornado, both, now, PlaceClock.written(WarningRules.endText(tornado)), true, false).contains("Piso más bajo que siga seco, lejos de ventanas. Hasta las 4:45 p. m. También vigente: Aviso de marejada ciclónica."));
        assertTrue(WarningText.body(flood, both, now, PlaceClock.written(WarningRules.endText(flood)), false, false).startsWith("Shelter on the lowest floor that stays dry. "));
    }

    /** What became of the warnings told about, for the notifications that are still showing. */
    @Test
    public void knowsWhatBecameOfAWarning() throws Exception {
        JSONObject messages = checks().getJSONArray("real").getJSONObject(0).getJSONObject("messages");
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        long now = IsoTime.parse("2026-05-18T21:46:00Z");
        List<JSONObject> listed = new ArrayList<>();
        listed.add(messages.getJSONObject("new"));
        for (WarningRules.News n : WarningRules.newsFor(told, levels, listed, "home", now)) WarningRules.remember(told, levels, n);
        listed.add(messages.getJSONObject("emergency"));
        for (WarningRules.News n : WarningRules.newsFor(told, levels, listed, "home", now)) WarningRules.remember(told, levels, n);
        // Both messages can be listed for a moment: the worse one counts.
        int events = 0;
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, listed, "home", now, new JSONObject(), now)) {
            if (!n.event.startsWith("2026.")) continue;
            events++;
            assertEquals(3, n.level, 0);
            assertEquals(messages.getJSONObject("emergency"), n.props);
        }
        assertEquals(1, events);
        assertEquals(0, WarningRules.sinceTold(told, levels, listed, "cabin", now, new JSONObject(), now).size());
        List<WarningRules.News> gone = WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now, new JSONObject(), now);
        assertTrue(gone.size() > 0);
        for (WarningRules.News n : gone) {
            assertNull(n.props);
            assertTrue(n.gone);
        }
        // At its end it's over, whatever the list.
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now + 24 * HOUR, new JSONObject(), now + 24 * HOUR)) assertFalse(n.gone);
        // Others drop off the list between two messages.
        told = new JSONObject().put("2026.KOUN.HW.W.0003@home", now + HOUR);
        assertEquals(0, WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now, new JSONObject(), now).size());
        assertEquals(1, WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now + 2 * HOUR, new JSONObject(), now + 2 * HOUR).size());
    }

    /** As on the page (engine.test.ts): "My location" moves on, its notification keeps its id. */
    @Test
    public void findsANotificationAfterAMove() throws Exception {
        String event = "2026.KOUN.TO.W.0045";
        JSONObject spots = new JSONObject();
        assertEquals("35.34,-97.49", WarningRules.spotTold(spots, event, "current", "35.34,-97.49"));
        spots.put(event + "@current", "35.22,-97.44");
        assertEquals("35.22,-97.44", WarningRules.spotTold(spots, event, "current", "35.34,-97.49"));
        Map<String, double[]> watched = new HashMap<>();
        watched.put("current", new double[] {35.34, -97.49});
        assertFalse(WarningRules.isAnothers(spots, event, "current", watched));
        // The first spot was saved since, and its notification is that place's.
        spots.put(event + "@saved", "35.22,-97.44");
        watched.put("saved", new double[] {35.2201, -97.4402});
        assertTrue(WarningRules.isAnothers(spots, event, "current", watched));
        assertFalse(WarningRules.isAnothers(spots, event, "saved", watched));
        assertEquals("35.340,-97.490", WarningRules.spotFor(spots, event, "current", "35.340,-97.490", watched));
        assertEquals("35.22,-97.44", WarningRules.spotFor(spots, event, "saved", "35.220,-97.440", watched));
        // My location isn't watched beside it any more: nobody else has it.
        watched.remove("current");
        assertFalse(WarningRules.isAnothers(spots, event, "saved", watched));
        // A few steps on it's the same place, and so it is for a spot noted to two decimals.
        assertTrue(WarningRules.isAt("35.220,-97.440", 35.222, -97.44));
        assertFalse(WarningRules.isAt("35.220,-97.440", 35.225, -97.435));
        assertTrue(WarningRules.isAt("35.22,-97.44", 35.2249, -97.4351));
        WarningRules.forgetOthers(spots, new JSONObject().put(event + "@saved", 1));
        assertFalse(spots.has(event + "@current"));
        assertTrue(spots.has(event + "@saved"));
    }

    /** As on the page (notification-owner.test.ts): of a place that isn't watched any more. */
    @Test
    public void takesDownWhatNobodyLooksAfter() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        JSONObject told = new JSONObject().put("w@current", now + HOUR).put("w@home", now + HOUR).put("x@gone", now - MINUTE).put("y@gone", now + HOUR);
        JSONObject spots = new JSONObject().put("w@current", "35.228,-97.440").put("w@home", "35.223,-97.440").put("x@gone", "42.360,-71.060").put("y@gone", "42.360,-71.060");
        Map<String, double[]> watched = new HashMap<>();
        watched.put("home", new double[] {35.223, -97.44});
        List<String> left = WarningRules.leftBehind(told, spots, watched, now);
        Collections.sort(left);
        assertEquals("[w@current, x@gone]", left.toString());
        // Home has taken it over: it's home's.
        spots.put("w@home", "35.228,-97.440");
        assertEquals("[x@gone]", WarningRules.leftBehind(told, spots, watched, now).toString());
    }

    /** As on the page (notification-owner.test.ts): deleted by mistake and saved again a minute later, the place is told again. */
    @Test
    public void tellsAPlaceAgainWhoseNotificationWasTakenDown() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        JSONObject told = new JSONObject(), levels = new JSONObject();
        for (String k : new String[] {"w@home", "id1@home", "z@home", "w@school", "id1@school"}) {
            told.put(k, now + HOUR);
            levels.put(k, 1);
        }
        JSONObject spots = new JSONObject().put("w@home", "35.223,-97.439").put("w@school", "35.232,-97.439").put("z@home", "35.300,-97.439");
        Map<String, double[]> watched = new HashMap<>();
        watched.put("school", new double[] {35.2316, -97.4392});
        WarningRules.takeOver(told, levels, spots, watched, now);
        assertEquals("[w@home]", WarningRules.leftBehind(told, spots, watched, now).toString());
        WarningRules.untell(told, levels, spots, "w", "35.223,-97.439", "home");
        // The other warning, whose notification is still there, stays noted.
        assertEquals(new TreeSet<>(Arrays.asList("w@school", "id1@school", "z@home")), told.keySet());
        assertEquals(told.keySet(), levels.keySet());
        assertEquals(new TreeSet<>(Arrays.asList("w@school", "z@home")), spots.keySet());
    }

    /** What {@link AlertsWorker} notes and forgets in one check, with these rules; {@code listed}: at every place in Oklahoma. Returns which places are told. */
    private static List<String> check(JSONObject[] notes, Map<String, double[]> watched, JSONObject listed, long now) throws Exception {
        JSONObject told = notes[0], levels = notes[1], spots = notes[2], missing = notes[3];
        List<String> rung = new ArrayList<>();
        WarningRules.takeOver(told, levels, spots, watched, now);
        for (Map.Entry<String, double[]> p : watched.entrySet()) {
            String here = String.format(Locale.US, "%.3f,%.3f", p.getValue()[0], p.getValue()[1]);
            List<JSONObject> list = listed == null || p.getValue()[0] > 40 ? new ArrayList<>() : Collections.singletonList(listed);
            for (WarningRules.News n : WarningRules.newsFor(told, levels, list, p.getKey(), now)) {
                if (WarningRules.heardAlready(told, levels, n, watched.keySet(), now)) {
                    WarningRules.remember(told, levels, n);
                    continue;
                }
                rung.add(p.getKey());
                String spot = WarningRules.spotFor(spots, n.event, p.getKey(), here, watched);
                WarningRules.remember(told, levels, n);
                spots.put(n.event + "@" + p.getKey(), spot);
            }
            for (WarningRules.News n : WarningRules.sinceTold(told, levels, list, p.getKey(), now, new JSONObject(), now)) {
                String spot = WarningRules.spotTold(spots, n.event, p.getKey(), here);
                if (!n.gone) missing.remove(n.event + "@" + p.getKey());
                else if (!WarningRules.isAt(spot, p.getValue()[0], p.getValue()[1]) || !WarningRules.goneForGood(missing, n.event, p.getKey(), now)) continue;
                if (n.props == null && !WarningRules.isAnothers(spots, n.event, p.getKey(), watched)) WarningRules.untell(told, levels, spots, n, spot, p.getKey(), watched, now);
            }
        }
        for (String key : WarningRules.leftBehind(told, spots, watched, now)) {
            int at = key.lastIndexOf('@');
            if (spots.has(key)) WarningRules.untell(told, levels, spots, key.substring(0, at), spots.optString(key), key.substring(at + 1));
        }
        WarningRules.forgetOthers(missing, told);
        return rung;
    }

    private static Map<String, double[]> at(Object... places) {
        // In this order, as the list has them.
        Map<String, double[]> out = new LinkedHashMap<>();
        for (int i = 0; i < places.length; i += 2) out.put((String) places[i], (double[]) places[i + 1]);
        return out;
    }

    /** As on the page (my-place.test.ts): the town on the screen is saved, becomes one's own, and one's own the one on the screen. */
    @Test
    public void tellsATownOnceWhateverItIsCalled() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:00:00Z");
        double[] norman = {35.2226, -97.4392}, tulsa = {36.154, -95.993};
        JSONObject flood = new JSONObject().put("id", "a").put("event", "Flash Flood Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T23:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.FF.W.0062.260520T2050Z-260520T2345Z/")));
        List<Map<String, double[]>> steps = Arrays.asList(
            at("current", norman, "looking", tulsa),
            at("current", norman, "saved", tulsa),
            at("current", tulsa, "looking", norman),
            at("current", tulsa, "home", norman),
            at("current", norman, "looking", tulsa));
        JSONObject[] notes = noNotes();
        // The town on the screen first, alone in it; then one's own rings, though that was told.
        assertEquals("[looking]", check(notes, at("current", new double[] {42.36, -71.06}, "looking", tulsa), flood, start - 4 * MINUTE).toString());
        assertEquals("[current]", check(notes, steps.get(0), flood, start).toString());
        for (int i = 1; i < steps.size(); i++) {
            assertEquals("step " + i, "[]", check(notes, steps.get(i), flood, start + 2 * i * MINUTE).toString());
            Set<String> there = new TreeSet<>();
            for (String id : steps.get(i).keySet()) there.add(WarningRules.spotFor(notes[2], eventIn(notes[0]), id, "", steps.get(i)));
            assertEquals("step " + i, new TreeSet<>(Arrays.asList("35.223,-97.439", "36.154,-95.993")), there);
        }
    }

    /** One warning rings once, wherever they look: not for a town on the screen when one's own was told of it, unless it has become worse. */
    @Test
    public void tellsWhatIsOnTheScreenOnlyIfNobodyWasTold() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:00:00Z");
        double[] norman = {35.2226, -97.4392}, tulsa = {36.154, -95.993}, enid = {36.396, -97.878};
        JSONObject flood = new JSONObject().put("id", "a").put("event", "Flash Flood Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T23:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.FF.W.0062.260520T2050Z-260520T2345Z/")));
        JSONObject[] notes = noNotes();
        assertEquals("[current]", check(notes, at("current", norman, "looking", tulsa), flood, start).toString());
        assertEquals("[]", check(notes, at("current", norman, "looking", enid), flood, start + 2 * MINUTE).toString());
        // Saved, it's told for itself, though somebody had looked at it before; and once.
        for (String rung : new String[] {"[saved]", "[]"}) assertEquals(rung, check(notes, at("current", norman, "saved", enid, "looking", tulsa), flood, start += 4 * MINUTE).toString());
    }

    /** The town on the screen on a drive along one warning, with one's own elsewhere: it's told at the start, as the selected place was. */
    @Test
    public void tellsADriveThroughOneWarningOnce() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:00:00Z");
        JSONObject flood = new JSONObject().put("id", "a").put("event", "Flash Flood Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T23:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.FF.W.0062.260520T2050Z-260520T2345Z/")));
        JSONObject[] notes = noNotes();
        for (int i = 0; i < 10; i++) {
            // Boston, outside of it.
            Map<String, double[]> places = at("current", new double[] {42.36, -71.06}, "looking", new double[] {35 + i * 0.25, -97.44});
            assertEquals("stop " + i, i == 0 ? "[looking]" : "[]", check(notes, places, flood, start + 2 * i * MINUTE).toString());
        }
    }

    private static String eventIn(JSONObject told) {
        for (String key : told.keySet()) if (key.contains("FF.W.0062")) return key.substring(0, key.lastIndexOf('@'));
        return "";
    }

    private static JSONObject[] noNotes() {
        return new JSONObject[] {new JSONObject(), new JSONObject(), new JSONObject(), new JSONObject()};
    }

    /** Also there: an extended warning goes on past the end that an older note of the same notification has. */
    @Test
    public void tellsASpotWithTwoNotesAgain() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:00:00Z");
        double[] norman = {35.2226, -97.4392}, boston = {42.36, -71.06};
        JSONObject flood = new JSONObject().put("id", "a").put("event", "Flash Flood Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T21:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.FF.W.0062.260520T2050Z-260520T2145Z/")));
        JSONObject longer = new JSONObject(flood.toString()).put("id", "b").put("sent", "2026-05-20T21:20:00Z").put("expires", "2026-05-20T23:30:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.EXT.KOUN.FF.W.0062.000000T0000Z-260520T2330Z/")));
        Object[][] chains = {
            // Home is deleted by mistake and saved again; another saved town is looked at for a minute; My location is switched off and on.
            {at("current", norman), at("home", norman), at("current", boston, "home", norman), at("current", boston), at("current", boston, "home", norman), "[home]"},
            {at("home", norman), at("current", norman), at("current", norman), at("b", boston), at("current", norman), "[current]"},
            {at("home", norman), at("current", norman), at("current", norman), at(), at("current", norman), "[current]"},
        };
        for (Object[] c : chains) {
            JSONObject[] notes = noNotes();
            @SuppressWarnings("unchecked") Map<String, double[]>[] places = Arrays.copyOf(c, 5, Map[].class);
            assertEquals(1, check(notes, places[0], flood, start).size());
            assertEquals("[]", check(notes, places[1], flood, start + 2 * MINUTE).toString());
            assertEquals("[]", check(notes, places[2], longer, start + 25 * MINUTE).toString());
            // Past the first end.
            assertEquals("[]", check(notes, places[3], longer, start + 50 * MINUTE).toString());
            assertEquals(c[5], check(notes, places[4], longer, start + 52 * MINUTE).toString());
            assertEquals("[]", check(notes, places[4], longer, start + 54 * MINUTE).toString());
        }
    }

    /** Also there. Missing from a single list it may only be between two messages. */
    @Test
    public void tellsOfAWarningThatCoversAPlaceAgain() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:00:00Z");
        JSONObject tornado = new JSONObject().put("id", "t").put("event", "Tornado Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T21:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.TO.W.0051.260520T2050Z-260520T2145Z/")));
        Map<String, double[]> home = at("home", new double[] {35.2226, -97.4392});
        JSONObject[] notes = noNotes();
        boolean[] on = {true, false, true, false, false, true, true};
        String[] rung = {"[home]", "[]", "[]", "[]", "[]", "[home]", "[]"};
        for (int i = 0; i < on.length; i++) assertEquals("check " + i, rung[i], check(notes, home, on[i] ? tornado : null, start + 2 * i * MINUTE).toString());
    }

    /** As on the page (engine.test.ts): a list that's a minute old still had it ending. */
    @Test
    public void tellsAgainWhenAWarningIsExtendedAsItEnds() throws Exception {
        long start = IsoTime.parse("2026-05-20T21:30:00Z");
        JSONObject flood = new JSONObject().put("id", "f").put("event", "Flash Flood Warning").put("sent", "2026-05-20T20:50:00Z").put("expires", "2026-05-20T21:45:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.NEW.KOUN.FF.W.0063.260520T2050Z-260520T2145Z/")));
        JSONObject longer = new JSONObject(flood.toString()).put("id", "g").put("sent", "2026-05-20T21:45:00Z").put("expires", "2026-05-20T23:30:00Z")
                .put("parameters", new JSONObject().put("VTEC", new JSONArray().put("/O.EXT.KOUN.FF.W.0063.000000T0000Z-260520T2330Z/")));
        Map<String, double[]> home = at("home", new double[] {35.2226, -97.4392});
        JSONObject[] notes = noNotes();
        assertEquals("[home]", check(notes, home, flood, start).toString());
        assertEquals("[]", check(notes, home, flood, start + 15 * MINUTE).toString());
        assertEquals("[home]", check(notes, home, longer, start + 20 * MINUTE).toString());
        // One of the servers may still be behind: what's known here to go on isn't news each time the other one says so.
        for (int i = 5; i < 12; i++) assertEquals("[]", check(notes, home, i % 2 == 0 ? longer : flood, start + 5 * i * MINUTE).toString());
    }

    /** Also there: of two older notes for one spot the worse one counts, whichever comes first. */
    @Test
    public void takesOverTheWorstThatWasTold() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        Map<String, double[]> watched = new HashMap<>();
        watched.put("again", new double[] {35.2226, -97.4392});
        for (double[] was : new double[][] {{0, 3}, {3, 0}}) {
            JSONObject told = new JSONObject().put("w@home", now + HOUR).put("w@current", now + HOUR);
            JSONObject levels = new JSONObject().put("w@home", was[0]).put("w@current", was[1]);
            JSONObject spots = new JSONObject().put("w@home", "35.223,-97.439").put("w@current", "35.223,-97.440");
            WarningRules.takeOver(told, levels, spots, watched, now);
            assertEquals(3, levels.optDouble("w@again"), 0);
            assertEquals(was[0] > was[1] ? "35.223,-97.439" : "35.223,-97.440", spots.optString("w@again"));
        }
    }

    /** Also there: Home is saved where My location is, and Norman beside it is asked about first. */
    @Test
    public void aNewPlaceTakesOverBeforeAnythingIsTakenDown() throws Exception {
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        JSONObject told = new JSONObject().put("w@norman", now + HOUR).put("w@current", now + HOUR), levels = new JSONObject();
        JSONObject spots = new JSONObject().put("w@norman", "35.229,-97.439").put("w@current", "35.223,-97.439");
        Map<String, double[]> watched = new HashMap<>();
        watched.put("norman", new double[] {35.2289, -97.4392});
        watched.put("home", new double[] {35.2226, -97.4392});
        assertEquals("[w@current]", WarningRules.leftBehind(told, spots, watched, now).toString());
        WarningRules.takeOver(told, levels, spots, watched, now);
        assertEquals("35.223,-97.439", spots.optString("w@home"));
        assertTrue(WarningRules.leftBehind(told, spots, watched, now).isEmpty());
    }

    /** As on the page (engine.test.ts): cancelled for a part and continued for the rest, a warning can be missing from one list. */
    @Test
    public void waitsForASecondListWithoutAWarning() throws Exception {
        String event = "2026.KOUN.TO.W.0045";
        JSONObject missing = new JSONObject();
        long at = IsoTime.parse("2026-05-20T21:00:00Z");
        assertFalse(WarningRules.goneForGood(missing, event, "home", IsoTime.NONE));
        assertFalse(WarningRules.goneForGood(missing, event, "home", at));
        assertFalse(WarningRules.goneForGood(missing, event, "home", at));
        assertFalse(WarningRules.goneForGood(missing, event, "home", at + 59_000));
        assertFalse(WarningRules.goneForGood(missing, event, "home", IsoTime.NONE));
        assertFalse(WarningRules.goneForGood(missing, event, "cabin", at + MINUTE));
        assertTrue(WarningRules.goneForGood(missing, event, "home", at + MINUTE));
    }

    /** As on the page (tell.test.ts): the NWS's list can be older than what our server has just sent. */
    @Test
    public void doesNotCountListsFromBeforeAPushedWarning() throws Exception {
        String event = "2026.KOUN.TO.W.0045";
        JSONObject missing = new JSONObject();
        long at = IsoTime.parse("2026-05-20T21:00:00Z");
        WarningRules.pushed(missing, new WarningRules.News(null, "id", event, "home", at + HOUR, 0), at);
        for (long list : new long[] {at - 2 * MINUTE, at - 30_000, at}) assertFalse(WarningRules.goneForGood(missing, event, "home", list));
        // The first that counts, and the second.
        assertFalse(WarningRules.goneForGood(missing, event, "home", at + 10_000));
        assertFalse(WarningRules.goneForGood(missing, event, "home", at + 40_000));
        assertTrue(WarningRules.goneForGood(missing, event, "home", at + 70_000));
    }

    @Test
    public void readsTimes() {
        assertEquals(1779139560000L, IsoTime.parse("2026-05-18T16:26:00-05:00"));
        assertEquals(1779139560000L, IsoTime.parse("2026-05-18T21:26:00.000Z"));
        assertEquals(IsoTime.NONE, IsoTime.parse("tomorrow"));
        assertEquals(IsoTime.NONE, IsoTime.parse(null));
    }
}
