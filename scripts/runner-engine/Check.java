import io.ionic.android_js_engine.Context;
import io.ionic.android_js_engine.NativeCapacitorAPI;
import io.ionic.android_js_engine.NativeJSFunction;
import io.ionic.android_js_engine.Runner;
import io.ionic.android_js_engine.capacitor_api.KVAPI;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.HashMap;
import java.util.Map;

/** Loads scripts and hands them what the page does, through the plugin's own classes and as its BackgroundRunner.kt does (check.sh). */
public final class Check {

    private static final Runner RUNNER = new Runner();
    private static int contexts;

    /** Null when it went well, else what the plugin would say. */
    private static String run(String script, boolean handOver) {
        Map<String, String> kept = new HashMap<>();
        String[] answer = {null};
        try {
            NativeCapacitorAPI api = new NativeCapacitorAPI();
            api.initKVAPI(new KVAPI() {
                @Override public void set(String key, String value) { kept.put(key, value); }
                @Override public String get(String key) { return kept.get(key); }
                @Override public void remove(String key) { kept.remove(key); }
            });
            Context context = RUNNER.createContext("check-" + contexts++, api);
            context.execute(script, false);
            if (!handOver) return null;
            for (String name : new String[] {"resolve", "reject"}) {
                context.registerFunction("_" + name, new NativeJSFunction(name, null) {
                    @Override public void run() { answer[0] = name + " " + getJsFunctionArgs(); }
                });
            }
            JSONObject widget = new JSONObject("{\"place\":{\"name\":\"Norman, OK\",\"lat\":35.22,\"lon\":-97.44},\"unit\":\"F\",\"now\":null,\"alert\":{\"event\":\"Aviso de inundación\",\"until\":\"2100-01-01T00:00:00Z\"}}");
            context.dispatchEvent("sync", new JSONObject()
                    .put("callbacks", new JSONObject().put("resolve", "__cbr::_resolve").put("reject", "__cbr::_reject"))
                    .put("dataArgs", new JSONObject().put("widget", widget)));
            RUNNER.waitForJobs();
        } catch (Exception e) {
            return e.toString();
        }
        if (answer[0] == null || !answer[0].startsWith("resolve")) return "it didn't take what the page hands over: " + answer[0];
        String widget = kept.get("widget");
        return widget != null && new JSONObject(widget).getJSONObject("alert").getString("event").equals("Aviso de inundación") ? null : "the widget it kept: " + widget;
    }

    public static void main(String[] files) throws Exception {
        // Whether this would notice at all.
        if (run("var a = ;", false) == null) throw new Exception("a script that can't be read passes");
        System.out.println(run("(e=>{if(e){}/•/.test(e)});", false) == null
                ? "The engine no longer makes up an error of its own: CLEARS in scripts/build-runner.mjs can go."
                : "The engine still makes up an error of its own, which CLEARS in scripts/build-runner.mjs is for.");
        boolean bad = false;
        for (String file : files) {
            String wrong = run(new String(Files.readAllBytes(Paths.get(file)), StandardCharsets.UTF_8), true);
            System.out.println(file + ": " + (wrong == null ? "starts" : "DOESN'T START ON A PHONE: " + wrong));
            bad |= wrong != null;
        }
        // Not by returning: the engine's own threads and memory don't matter here any more.
        Runtime.getRuntime().halt(bad || files.length == 0 ? 1 : 0);
    }
}
