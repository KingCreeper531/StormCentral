// The built script in this engine, with answers of its own. What it says and when is tested in src/native/desktop/watch.test.ts.
#include "test.h"
#include "watcher.h"
#include <algorithm>
#include <cstdlib>
#include <mutex>

using namespace storm;
using namespace storm::watch;
using namespace std::chrono_literals;

namespace {
/// A weather service with one warning, and notes what was asked and said.
struct Seen : Around {
    std::mutex lock;
    std::vector<std::pair<std::string, std::string>> said;

    void add(const std::string& what, const std::string& v) {
        const std::lock_guard l(lock);
        said.emplace_back(what, v);
    }
    std::vector<std::string> all(std::string_view what) {
        const std::lock_guard l(lock);
        std::vector<std::string> v;
        for (const auto& [w, s] : said)
            if (w == what) v.push_back(s);
        return v;
    }
    std::vector<std::string> wait(std::string_view what, int seconds = 20) {
        for (int i = 0; i < seconds * 20 && all(what).empty() && all("broken").empty(); i++) std::this_thread::sleep_for(50ms);
        return all(what);
    }
    std::optional<Answer> ask(const Question& q) override {
        add("asked", q.url + " " + q.cookie);
        if (q.url.find("/alerts/active") == q.url.npos) return Answer{404, "[]", "{}"};
        const std::string id = "urn:oid:2.49.0.1.840.0.test.001.1", soon = iso(now_ms()), later = iso(now_ms() + 3'600'000);
        const Json box = parse("[[[-97.6,35.1],[-97.3,35.1],[-97.3,35.4],[-97.6,35.4],[-97.6,35.1]]]");
        const Json about{{"id", id}, {"areaDesc", "Cleveland, OK"}, {"event", "Tornado Warning"}, {"severity", "Extreme"}, {"certainty", "Observed"}, {"urgency", "Immediate"}, {"status", "Actual"}, {"messageType", "Alert"}, {"sent", soon}, {"effective", soon}, {"onset", soon}, {"expires", later}, {"ends", later}, {"headline", "Tornado Warning"}, {"description", "A tornado was seen near Norman."}, {"instruction", "Take cover now."}, {"senderName", "NWS Norman OK"}, {"affectedZones", Json::array()}, {"references", Json::array()}, {"parameters", Json::object()}};
        const Json feature{{"id", id}, {"type", "Feature"}, {"geometry", {{"type", "Polygon"}, {"coordinates", box}}}, {"properties", about}};
        return Answer{200, R"([["content-type","application/json"]])", say(Json{{"type", "FeatureCollection"}, {"updated", soon}, {"features", Json::array({feature})}})};
    }
    bool notify(const Json& n) override { return add("notify", say(n)), true; }
    void close(const std::string& t) override { add("close", t); }
    void tray(const std::string& w) override { add("tray", w); }
    void keep(const std::string& k, const std::optional<std::string>& v) override { add("keep", k + "=" + v.value_or("-")); }
    void log(const std::string& l) override { add("log", l); }
    void ready() override { add("ready", ""); }
    void broken(const std::string& w) override { add("broken", w); }
};

std::string note() {
    const Json place{{"id", "home"}, {"name", "Norman, OK"}, {"lat", 35.2226}, {"lon", -97.4395}, {"country", "US"}, {"source", "search"}};
    return say(Json{{"v", 1}, {"lang", "en"}, {"canadaLang", "en"}, {"gauges", {{"radiusKm", 50}, {"picks", Json::array()}}},
        {"watch", {{"settings", {{"enabled", true}, {"level", "warnings"}, {"watchCurrent", false}}}, {"places", Json::array({place})}, {"rules", Json::array()}, {"units", {{"temp", "F"}, {"wind", "mph"}}}, {"drone", {{"altitudeM", 100}, {"profileId", "x"}}}, {"community", nullptr}, {"server", nullptr}, {"lang", "en"}}},
        {"tray", {{"place", place}, {"example", false}, {"unit", "F"}, {"h24", false}, {"source", "auto"}, {"googleKey", ""}}}});
}
From from(std::map<std::string, std::string> saved) {
    auto script = read_file(STORM_WATCH_JS);
    return {script.value_or(""), "https://site.example", std::move(saved), "session=secret", {}};
}
bool has(const std::string& s, std::string_view what) { return s.find(what) != s.npos; }
}

TEST(tells_of_a_warning_once) {
    const auto seen = std::make_shared<Seen>();
    {
        Watcher w(from({{"stormcentral:alerts:watching", note()}}), seen);
        const auto told = seen->wait("notify");
        CHECK(!told.empty() && has(told[0], "Tornado Warning") && has(told[0], "Norman, OK"));
        CHECK(seen->wait("log") == std::vector<std::string>{"looked for warnings"});
        for (const auto& b : seen->all("broken")) CHECK_FOR(b, false);
        CHECK(std::ranges::any_of(seen->all("tray"), [](const auto& t) { return has(t, R"("badge":"red")"); }));
        // The sign-in is for the app's own server alone.
        for (const auto& a : seen->all("asked")) CHECK_FOR(a, a.starts_with("https://site.example/") == has(a, "session=secret"));
        CHECK(w.silent() < 10s);
    }
    // Started anew with what it left behind, it says nothing again.
    std::map<std::string, std::string> left{{"stormcentral:alerts:watching", note()}};
    for (const auto& k : seen->all("keep"))
        if (const auto at = k.find('='); at != k.npos) left[k.substr(0, at)] = k.substr(at + 1);
    const auto again = std::make_shared<Seen>();
    const Watcher w(from(left), again);
    CHECK(again->wait("log").size() == 1 && again->all("notify").empty());
}
TEST(a_page_that_left_nothing_stays) {
    const auto seen = std::make_shared<Seen>();
    const Watcher w(from({}), seen);
    const auto why = seen->wait("broken");
    CHECK(why.size() == 1 && has(why[0], "nothing to watch by") && seen->all("ready").empty());
}
TEST(a_script_that_goes_wrong_is_said_and_one_that_never_ends_can_be_stopped) {
    const auto seen = std::make_shared<Seen>();
    auto bad = from({});
    bad.script = "globalThis.start = () => { throw new Error('oh no') }";
    { const Watcher w(bad, seen); CHECK(has(seen->wait("broken").at(0), "oh no")); }
    bad.script = "globalThis.start = () => { host.log('begins'); for (;;); }";
    const auto ends = std::make_shared<Seen>();
    { const Watcher w(bad, ends); ends->wait("log"); }
    CHECK(ends->all("broken").empty());
    bad.script = "const a = []; globalThis.start = () => { for (;;) a.push('x'.repeat(1000) + a.length) }";
    const auto much = std::make_shared<Seen>();
    { const Watcher w(bad, much); CHECK(much->wait("broken", 60).size() == 1); }
}
TEST(asks_only_what_is_encrypted_or_ours) {
    CHECK(may_ask("https://api.weather.gov/alerts/active", "https://a.b") && may_ask("http://127.0.0.1:80/x", "http://127.0.0.1:80"));
    CHECK(!may_ask("http://api.weather.gov/", "https://a.b") && !may_ask("file:///etc/passwd", "https://a.b") && !may_ask("", "https://a.b"));
}
