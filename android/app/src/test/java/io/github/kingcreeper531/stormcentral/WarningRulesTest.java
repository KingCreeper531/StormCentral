package io.github.kingcreeper531.stormcentral;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.TimeZone;
import java.util.regex.Pattern;

/** Android's rules for telling about warnings, on the same list the page's tests run (src/lib/alerting/engine.test.ts). */
public class WarningRulesTest {

    private static final long MINUTE = 60_000L;
    private static final long HOUR = 60 * MINUTE;

    private static JSONObject checks() throws IOException, JSONException {
        return checks("warning-checks.json");
    }

    /** One of the files the page's own tests answer to as well. */
    static JSONObject checks(String name) throws IOException, JSONException {
        File dir = new File("").getAbsoluteFile();
        while (dir != null && !new File(dir, "src/lib/alerting/" + name).exists()) dir = dir.getParentFile();
        return new JSONObject(new String(Files.readAllBytes(new File(dir, "src/lib/alerting/" + name).toPath()), StandardCharsets.UTF_8));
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
                            String body = WarningText.body(story.getJSONObject("messages").getJSONObject(name), new ArrayList<JSONObject>(), at, false, false);
                            JSONObject called = story.optJSONObject("called");
                            if (called != null && called.has(name)) assertEquals(when, called.getString(name), WarningText.event(story.getJSONObject("messages").getJSONObject(name)));
                            if (says != null) assertTrue(when + ": " + body, body.matches("^" + Pattern.quote(says) + (says.isEmpty() ? "" : " ") + "(Until|From) .*"));
                        }
                        // What it says about the place's other warning, right after the times.
                        JSONObject adds = check.optJSONObject("adds") == null ? null : check.getJSONObject("adds").optJSONObject(place);
                        List<JSONObject> all = new ArrayList<>();
                        for (int i = 0; listed != null && i < listed.length(); i++) all.add(story.getJSONObject("messages").getJSONObject(listed.getString(i)));
                        for (int i = 0; listed != null && i < listed.length(); i++) {
                            String body = WarningText.body(all.get(i), all, at, false, false);
                            String says = adds == null ? "" : adds.optString(listed.getString(i), "");
                            if (says.isEmpty()) assertFalse(when + ": " + body, body.contains("also in effect"));
                            else assertTrue(when + ": " + body, body.matches("(?s).*Until [0-9:]+ [AP]M\\. " + Pattern.quote(says) + " .*"));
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
            assertTrue(WarningText.body(sent, new ArrayList<JSONObject>(), now, false, false).startsWith("Until further notice. "));
            assertTrue(WarningText.body(sent, new ArrayList<JSONObject>(), now, true, false).startsWith("Hasta nuevo aviso. "));
        }
        assertFalse(WarningRules.openEnded(new JSONObject(hurricane.toString()).put("ends", hurricane.getString("expires")).put("parameters", new JSONObject())));
        assertFalse(WarningRules.openEnded(checks().getJSONArray("real").getJSONObject(0).getJSONObject("messages").getJSONObject("new")));

        // Gone from the list while its message still runs: taken back. After that the next bulletin is only late, for six hours.
        JSONObject told = new JSONObject();
        JSONObject levels = new JSONObject();
        List<JSONObject> here = new ArrayList<>();
        here.add(hurricane);
        for (WarningRules.News n : WarningRules.newsFor(told, levels, here, "home", now)) WarningRules.remember(told, levels, n);
        List<JSONObject> none = new ArrayList<>();
        assertEquals("taken back", 1, count(WarningRules.sinceTold(told, levels, none, "home", ranOut - HOUR)));
        assertEquals("late", 0, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + HOUR)));
        assertEquals("late", 0, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + 5 * HOUR)));
        assertEquals("over", 1, count(WarningRules.sinceTold(told, levels, none, "home", ranOut + 7 * HOUR)));
    }

    /** Of the event itself: each message is noted too. */
    private static int count(List<WarningRules.News> since) {
        int n = 0;
        for (WarningRules.News x : since) if (x.event.equals("2022.KTBW.HU.W.1009")) n++;
        return n;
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

    /** As the page words them (src/lib/alerting/engine.test.ts). */
    @Test
    public void asksWhetherTheExampleIsTheirPlace() throws Exception {
        JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("headline", "For Cleveland County").put("expires", "2026-05-20T16:45:00-05:00");
        JSONObject flood = new JSONObject(tornado.toString()).put("event", "Flash Flood Warning");
        JSONObject wind = new JSONObject(tornado.toString()).put("event", "High Wind Warning");
        List<JSONObject> none = new ArrayList<>();
        long now = IsoTime.parse("2026-05-20T16:00:00-05:00");
        String asks = "For Cleveland County. Is this your place? Say where you are.";
        assertEquals("Until 4:45 PM. If you're there: take cover now. " + asks, WarningText.body(tornado, none, now, false, false, true));
        assertEquals("Hasta las 4:45 p. m. Si estás ahí: refúgiate ahora. For Cleveland County. ¿Es este tu lugar? Di dónde estás.", WarningText.body(tornado, none, now, true, false, true));
        assertEquals("Until 4:45 PM. If you're there: move to higher ground now. " + asks, WarningText.body(flood, none, now, false, false, true));
        assertEquals("Until 4:45 PM. " + asks, WarningText.body(wind, none, now, false, false, true));
        List<JSONObject> both = new ArrayList<>();
        both.add(tornado);
        both.add(flood);
        assertFalse(WarningText.body(tornado, both, now, false, false, true).contains("If you're there"));
        assertEquals("Until 4:45 PM. For Cleveland County", WarningText.body(tornado, none, now, false, false));
    }

    /** A phone in New York, a place in Oklahoma, where it's an hour earlier. */
    @Test
    public void saysTheTimeAtThePlace() throws Exception {
        TimeZone phone = TimeZone.getDefault();
        TimeZone.setDefault(TimeZone.getTimeZone("America/New_York"));
        try {
            JSONObject tornado = new JSONObject().put("event", "Tornado Warning").put("headline", "Tornado Warning issued December 22 at 6:13PM CST until December 22 at 6:45PM CST")
                    .put("expires", "2026-12-22T18:45:00-06:00").put("ends", "2026-12-22T18:45:00-06:00");
            List<JSONObject> none = new ArrayList<>();
            long now = IsoTime.parse("2026-12-22T18:14:00-06:00");
            String rest = "Tornado Warning issued December 22 at 6:13PM CST until December 22 at 6:45PM CST";
            assertEquals("Until 6:45 PM. " + rest, WarningText.body(tornado, none, now, false, false));
            assertEquals("Hasta las 18:45. " + rest, WarningText.body(tornado, none, now, true, true));
            // After midnight at the phone, still the same day at the place.
            tornado.put("ends", "2026-12-22T23:30:00-06:00");
            assertEquals("Until 11:30 PM. " + rest, WarningText.body(tornado, none, IsoTime.parse("2026-12-22T22:50:00-06:00"), false, false));
            // One sent ahead of time.
            tornado.put("onset", "2026-12-23T06:00:00-06:00").put("ends", "2026-12-23T18:00:00-06:00");
            assertEquals("From Wed 6:00 AM until 6:00 PM. " + rest, WarningText.body(tornado, none, now, false, false));
            // Midnight goes by the day that ends with it.
            tornado.put("onset", "2026-12-23T06:00:00-06:00").put("ends", "2026-12-24T00:00:00-06:00");
            assertEquals("From Wed 6:00 AM until midnight. " + rest, WarningText.body(tornado, none, now, false, false));
            tornado.remove("onset");
            assertEquals("Until midnight Wednesday. " + rest, WarningText.body(tornado, none, now, false, false));
            assertEquals("Hasta la medianoche del miércoles. " + rest, WarningText.body(tornado, none, now, true, true));
            tornado.put("ends", "2026-12-23T00:00:00-06:00");
            assertEquals("Until midnight tonight. " + rest, WarningText.body(tornado, none, now, false, false));
            // Without an offset: by the phone's clock.
            tornado.remove("onset");
            tornado.put("ends", "2026-12-23T00:45:00Z");
            assertEquals("Until 7:45 PM. " + rest, WarningText.body(tornado, none, now, false, false));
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
        assertEquals("Hasta las 4:45 p. m. También vigente: Emergencia de inundación repentina. Piso más bajo que siga seco, lejos de ventanas.", WarningText.body(tornado, both, now, true, false));
        assertEquals("Hasta las 6:45 p. m. También vigente: Aviso de tornado. Refúgiate en el piso más bajo que siga seco.", WarningText.body(flood, both, now, true, false));
        tornado.put("description", "This is a TORNADO EMERGENCY for Norman.");
        flood.put("description", "");
        assertEquals("Hasta las 4:45 p. m. También vigente: Aviso de inundación repentina. Piso más bajo que siga seco, lejos de ventanas.", WarningText.body(tornado, both, now, true, false));
        assertEquals("Hasta las 6:45 p. m. También vigente: Emergencia de tornado. Refúgiate en el piso más bajo que siga seco.", WarningText.body(flood, both, now, true, false));
        // An emergency inside another kind of alert counts, a watch never does (as slabLevel and warningKind on the page).
        flood.put("event", "Hurricane Local Statement").put("description", "A FLASH FLOOD EMERGENCY is in effect.");
        assertTrue(WarningText.body(tornado, both, now, false, false).contains("Flash Flood Emergency also in effect. "));
        flood.put("event", "Flash Flood Watch");
        assertFalse(WarningText.body(tornado, both, now, false, false).contains("also in effect"));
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
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, listed, "home", now)) {
            if (!n.event.startsWith("2026.")) continue;
            events++;
            assertEquals(3, n.level, 0);
            assertEquals(messages.getJSONObject("emergency"), n.props);
        }
        assertEquals(1, events);
        assertEquals(0, WarningRules.sinceTold(told, levels, listed, "cabin", now).size());
        List<WarningRules.News> gone = WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now);
        assertTrue(gone.size() > 0);
        for (WarningRules.News n : gone) {
            assertNull(n.props);
            assertTrue(n.gone);
        }
        // At its end it's over, whatever the list.
        for (WarningRules.News n : WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now + 24 * HOUR)) assertFalse(n.gone);
        // Others drop off the list between two messages.
        told = new JSONObject().put("2026.KOUN.HW.W.0003@home", now + HOUR);
        assertEquals(0, WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now).size());
        assertEquals(1, WarningRules.sinceTold(told, levels, new ArrayList<JSONObject>(), "home", now + 2 * HOUR).size());
    }

    /** As on the page (engine.test.ts): "My location" moves on, its notification keeps its id. */
    @Test
    public void findsANotificationAfterAMove() throws Exception {
        String event = "2026.KOUN.TO.W.0045";
        JSONObject spots = new JSONObject();
        assertEquals("35.34,-97.49", WarningRules.spotTold(spots, event, "current", "35.34,-97.49"));
        spots.put(event + "@current", "35.22,-97.44");
        assertEquals("35.22,-97.44", WarningRules.spotTold(spots, event, "current", "35.34,-97.49"));
        assertFalse(WarningRules.isAnothers(spots, event, "current", "35.34,-97.49"));
        // The first spot was saved since, and is told about under the same id.
        spots.put(event + "@saved", "35.22,-97.44");
        assertTrue(WarningRules.isAnothers(spots, event, "current", "35.34,-97.49"));
        assertFalse(WarningRules.isAnothers(spots, event, "current", "35.22,-97.44"));
        assertFalse(WarningRules.isAnothers(spots, event, "saved", "35.22,-97.44"));
        WarningRules.forgetOthers(spots, new JSONObject().put(event + "@saved", 1));
        assertFalse(spots.has(event + "@current"));
        assertTrue(spots.has(event + "@saved"));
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
