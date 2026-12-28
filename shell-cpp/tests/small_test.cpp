// Settings, the tray, small files, texts, what was told, and the shell's own pages.
#include "base64.h"
#include "pages.h"
#include "settings.h"
#include "test.h"
#include "told.h"
#include "tray.h"
#include "utf8.h"

using namespace storm;

TEST(takes_only_known_settings_that_are_true_or_false) {
    CHECK(settings::patch({{"closeToTray", false}}) == settings::Patch{false, {}});
    for (const char* bad : {"{}", "[]", "null", "\"x\"", R"({"closeToTray":1})", R"({"trayHintShown":true})", R"({"closeToTray":true,"x":true})", "{"}) CHECK_FOR(bad, !settings::patch(parse(bad)));
}
TEST(reads_what_the_old_app_wrote_and_mends_the_rest) {
    using settings::Settings, settings::Store;
    const test::Dir d;
    const auto file = d.path / "settings.json";
    CHECK(Store(file).get() == Settings());
    write_whole(file, R"({"closeToTray": false, "launchAtLogin": "yes", "trayHintShown": true, "later": 5})");
    Store s(file);
    CHECK(s.get() == Settings{false, false, true, true});
    write_whole(d.path / "stays.json", R"({"putAway": false})");
    CHECK(!Store(d.path / "stays.json").get().put_away);
    auto now = s.get();
    now.launch_at_login = true;
    CHECK(s.set(now));
    CHECK(parse(*read_file(file)) == parse(R"({"closeToTray":false,"launchAtLogin":true,"trayHintShown":true,"later":5})"));
    for (const char* bad : {"{half", "[1]", "7"}) {
        write_whole(file, bad);
        CHECK_FOR(bad, Store(file).get() == Settings() && Store(file).set({}));
    }
}

namespace {
std::string png(uint32_t w, uint32_t h) {
    const auto b64 = [](std::string_view b) {
        constexpr const char* l = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        std::string o;
        for (size_t i = 0; i < b.size(); i += 3) {
            uint32_t n = 0;
            for (size_t j = 0; j < 3; j++) n = n << 8 | (i + j < b.size() ? static_cast<unsigned char>(b[i + j]) : 0);
            for (size_t j = 0; j < 4; j++) o += i + j > b.size() ? '=' : l[n >> (18 - 6 * j) & 63];
        }
        return o;
    };
    std::string b("\x89PNG\r\n\x1a\n\0\0\0\rIHDR", 16);
    for (const uint32_t n : {w, h})
        for (int s = 24; s >= 0; s -= 8) b += static_cast<char>(n >> s & 255);
    return "data:image/png;base64," + b64(b);
}
}
TEST(takes_what_the_page_draws) {
    const auto s = tray::status({{"text", "76°F"}, {"tooltip", "Tornado Warning until 4:30 PM\nNorman, OK\x07: 76°F"}, {"iconDataUrl", png(32, 32)}, {"badge", "red"}});
    CHECK(s && s->icon && s->icon->size() == 24 && s->text == "76°F" && s->tooltip == "Tornado Warning until 4:30 PM\nNorman, OK: 76°F");
}
TEST(refuses_what_is_off) {
    const auto with = [](const char* key, const Json& v) {
        Json o{{"text", "a"}, {"tooltip", "b"}};
        o[key] = v;
        return tray::status(o);
    };
    CHECK(with("extra", 1));
    CHECK(!with("text", 1) && !with("text", std::string(201, 'a')) && !with("tooltip", nullptr) && !with("badge", "blue"));
    const std::string kind = "data:image/png;base64,";
    for (const auto& i : {png(32, 16), png(8, 8), png(60000, 60000), std::string("data:image/svg+xml,x"), kind, kind + "@@@", kind + "iVBORw0KGgo=", kind + std::string(70000, 'A')}) CHECK_FOR(i.substr(0, 60), !with("iconDataUrl", i));
    CHECK(!tray::status(Json::array()) && !tray::status(parse("{")));
}
TEST(cuts_the_tooltip_between_letters) {
    CHECK(tray::tooltip({"", std::string(126, 'a') + "🌪", {}}) == std::string(126, 'a'));
    CHECK(tray::tooltip({}) == "Storm Central");
}

TEST(reads_any_bytes_as_letters) {
    CHECK(utf8::plain("a\xff\xc3\xe2\x82z\xed\xa0\x80\xf4\x90\x80\x80\xc0\xaf") != "" && utf8::units("é🌪") == 3 && utf8::plain("é\xc2\x85🌪", 2) == "é🌪");
    CHECK(utf8::from_utf16le(std::string("A\0\x3c\xd8\x2a\xdf\x3c\xd8", 8)) == "A🌪\xef\xbf\xbd");
    CHECK(utf8::from_latin1("caf\xe9") == "café");
    for (int first = 0; first < 256; first++) {
        const std::string s{static_cast<char>(first)};
        std::string_view v = s;
        CHECK((utf8::next(v) == 0xfffd) == (first >= 128) && v.empty());
    }
}
TEST(reads_base64_strictly) {
    CHECK(from_base64("aGk=") == "hi" && from_base64("aGkh") == "hi!" && from_base64("aA==") == "h" && from_base64("") == "");
    for (const char* bad : {"a", "aGk", "aG=k", "====", "a===", "aGk\n", "aGl=", "aG k"}) CHECK_FOR(bad, !from_base64(bad));
}
TEST(tells_the_time_as_the_log_does) {
    CHECK(iso(0) == "1970-01-01T00:00:00.000Z");
    CHECK(iso(1'798'481'839'930) == "2026-12-28T18:17:19.930Z");
    CHECK(iso(1'709'164'800'005) == "2024-02-29T00:00:00.005Z");
}
TEST(keeps_the_log_small_and_on_one_line_each) {
    const test::Dir d;
    const auto file = d.path / "logs" / "main.log";
    Log(file).say("a\nb");
    CHECK(read_file(file)->ends_with(" a b\n"));
    write_whole(file, std::string(1'000'001, 'x'));
    Log{file};
    CHECK(fs::file_size(file) == 0);
}

TEST(reads_what_the_page_says_it_told) {
    const std::string pairs = R"([["stormcentral:alerts:v1","{\"a\":1}"]])";
    for (const auto& a : {pairs, say(Json(pairs))}) CHECK_FOR(a, told::read(a)->at("stormcentral:alerts:v1") == R"({"a":1})");
    for (const char* bad : {"null", R"("")", "", "[[1,2]]", "[\"a\"]", "[[\"a\"]]"}) CHECK_FOR(bad, !told::read(bad));
}
TEST(puts_back_only_what_there_is) {
    CHECK(!told::script("https://a.b", {}, "x"));
    const told::Kept kept{{"k", "</script>\""}, {"gone", std::nullopt}};
    const auto s = *told::script("https://a.b", kept, "x");
    CHECK(s.find(R"(location.origin!=="https://a.b")") != s.npos && s.find(R"("gone":null)") != s.npos && s.find(R"(</script>\")") != s.npos);
    CHECK(told::from_json(told::to_json(kept)) == kept && told::from_json(parse("[")).empty());
}

namespace {
size_t count(std::string_view in, std::string_view what) {
    size_t n = 0;
    for (size_t at = 0; (at = in.find(what, at)) != in.npos; at += what.size()) n++;
    return n;
}
}
TEST(leads_to_the_weather_services_warnings_before_anything_else) {
    const auto p = pages::offline("https://app.example.com/", "ERR_NAME_NOT_RESOLVED", false);
    const auto first = p.find("href=\"https://www.weather.gov/alerts\""), second = p.find("href=\"https://app.example.com/\"");
    CHECK(count(p, "href=\"") == 2 && first < second && second != p.npos);
    CHECK(count(p, "There may be a warning you can't see here.") == 1 && count(p, "(ERR_NAME_NOT_RESOLVED)") == 1);
}
TEST(speaks_the_systems_language) {
    for (const char* l : {"es", "es-MX", "ES-es", "es_US.UTF-8"}) CHECK_FOR(l, pages::is_spanish(l));
    for (const char* l : {"", "en-US", "de-DE", "est-EE"}) CHECK_FOR(l, !pages::is_spanish(l));
    const auto p = pages::offline("https://x/", "x", true);
    CHECK(count(p, "lang=\"es\"") == 1 && count(p, "Puede haber un aviso") == 1 && count(p, "Reintentar") == 1);
}
TEST(cant_be_made_to_show_anything_by_what_the_failure_is_called) {
    const auto p = pages::offline("https://x/</script><script>1", "<img src=x onerror=\"y\">", false);
    CHECK(count(p, "<img") == 0 && count(p, "<script>") == 1);
    CHECK(count(pages::bar_state("https://example.com/\"</script>", true, false, false), "\"\"") == 0);
}
TEST(the_bar_reads_on_any_color) {
    CHECK(!pages::reads_dark_on(pages::back_color("#101c34")) && pages::reads_dark_on(pages::back_color("#f4f1e8")));
    CHECK(pages::back_color({}) == pages::FRAME && pages::back_color("#zz0000") == pages::FRAME);
    const auto b = pages::bar({"https://example.com/", "#f4f1e8", true});
    CHECK(count(b, "Abrir en tu navegador") == 2 && count(b, "background:#f4f1e8;color:#14171c") == 1 && count(b, "{{") == 0);
}
TEST(tells_the_page_whether_its_seen) {
    CHECK(count(told::seen(true), "===undefined)===true)return;delete document.hidden;") == 1 && count(told::seen(false), "===false)return;Object.defineProperty(document,\"hidden\"") == 1);
}
