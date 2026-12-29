package io.github.kingcreeper531.stormcentral;

import org.json.JSONArray;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * What Android's own code puts first of the lists that same.mjs saw, beside the page's top and the page's widget: java Same <out of same.mjs>...
 * Compiled with -sourcepath android/app/src/main/java and the jars of scripts/test-android-java.sh.
 */
public class Same {
    public static void main(String[] files) throws Exception {
        int cases = 0, tops = 0;
        Map<String, Integer> faults = new TreeMap<>();
        for (String file : files) {
            JSONArray all = new JSONObject(new String(Files.readAllBytes(Paths.get(file)), StandardCharsets.UTF_8)).getJSONArray("cases");
            for (int i = 0; i < all.length(); i++) {
                JSONObject c = all.getJSONObject(i);
                List<JSONObject> read = new ArrayList<>();
                JSONArray listed = c.getJSONArray("listed");
                for (int k = 0; k < listed.length(); k++) read.add(AlertReader.read(new JSONObject().put("properties", listed.getJSONObject(k))));
                long now = c.getLong("now");
                JSONObject own = WidgetWarning.of(read, false, c.getDouble("lat"), c.getDouble("lon"), now, now), page = c.optJSONObject("widget");
                String a = own == null ? "none" : own.getString("id") + " " + own.getString("event") + " " + own.getInt("rank");
                String b = page == null ? "none" : page.getString("id") + " " + page.getString("event") + " " + page.getInt("rank");
                String top = c.optString("top", "none");
                cases++;
                if (!a.equals(b)) faults.merge("widget: " + c.getString("place") + " android " + a + " / page " + b, 1, Integer::sum);
                if (!c.isNull("top")) { tops++; if (own == null || !own.getString("id").equals(top)) faults.merge("top: " + c.getString("place") + " android " + a + " / top " + top, 1, Integer::sum); }
            }
        }
        System.out.println(cases + " lists, " + tops + " with a warning on top, " + faults.size() + " kinds of difference");
        for (Map.Entry<String, Integer> f : faults.entrySet()) System.out.println(f.getValue() + " x " + f.getKey());
    }
}
