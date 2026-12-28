#include "bridge.h"
#include "test.h"

using namespace storm;
using namespace storm::bridge;

namespace {
constexpr const char* APP = "https://app.stormcentralwx.com/?mode=severe";
const address::Home home = *address::Home::of("https://app.stormcentralwx.com");
std::string message(const std::string& ask, const Json& with) { return say(Json{{"token", "t"}, {"id", 7}, {"ask", ask}, {"with", with}}); }
template <class T> std::optional<T> hears(const std::string& ask, const Json& with) {
    const auto h = hear(message(ask, with), APP, "t", home);
    const auto* a = h ? std::get_if<T>(&h->ask) : nullptr;
    return a ? std::optional(*a) : std::nullopt;
}
std::string_view refused(const std::string& ask, const Json& with) {
    const auto h = hear(message(ask, with), APP, "t", home);
    return !h && h.error().id == 7 ? h.error().why : "";
}
bool stranger(const std::string& text, std::string_view from, std::string_view token) {
    const auto h = hear(text, from, token, home);
    return !h && !h.error().id;
}
}

TEST(hears_the_apps_own_page_only) {
    const auto show = message("show", nullptr);
    CHECK(hear(show, APP, "t", home)->id == 7 && hears<ask::ShowWindow>("show", nullptr));
    for (const char* from : {"https://evil.example/", "about:blank", "data:text/html,x", "null", "", "https://www.youtube.com/embed/x", "http://app.stormcentralwx.com/"}) CHECK_FOR(from, stranger(show, from, "t"));
    // Another window of the app's, or a frame in it, doesn't know this window's word.
    CHECK(stranger(show, APP, "other"));
    CHECK(stranger(message("show", std::string(200'000, 'x')), APP, "t"));
    for (const char* bad : {"{", "", "[]", "null", "7", R"({"token":"t","ask":"show"})", R"({"token":"t","id":-1,"ask":"show"})", R"({"token":"t","id":1.5,"ask":"show"})", R"({"token":["t"],"id":1,"ask":"show"})", "{\"token\":\"t\",\"id\":1,\"ask\":\"\xff\"}"}) CHECK_FOR(bad, stranger(bad, APP, "t"));
}
TEST(checks_what_is_asked) {
    CHECK(hears<settings::Patch>("setSettings", {{"closeToTray", true}}) == settings::Patch{true, {}});
    CHECK(refused("setSettings", {{"closeToTray", "yes"}}) == "Invalid settings");
    CHECK(refused("tray", {{"text", 1}}) == "Invalid tray status");
    CHECK(refused("closeNote", "7") == "Invalid notification");
    CHECK(refused("run", "calc.exe") == "Unknown");
    CHECK(!hears<ask::OpenOutside>("outside", {{"url", "file:///etc/passwd"}})->what);
    std::string title;
    for (int i = 0; i < 300; i++) title += std::string("T\0", 2);
    const auto n = *hears<Note>("notify", {{"title", title}, {"body", "a\nb"}, {"tag", "stormcentral-5"}, {"stays", true}});
    CHECK(n.id == 7 && n.title == std::string(200, 'T') && n.body == "a\nb" && n.tag == "stormcentral-5" && !n.silent && n.stays);
    const auto m = *hears<ask::Moved>("moved", {{"n", -1}, {"lost", {"a", 5, std::string(100, 'k')}}});
    CHECK(m.n == -1 && m.lost.size() == 3 && m.lost[1].empty() && m.lost[2].size() == 80);
}
TEST(what_is_nested_a_hundred_thousand_deep_does_no_harm) {
    const std::string deep = R"({"token":"t","id":7,"ask":"moved","with":{"lost":)" + std::string(90'000, '[') + std::string(90'000, ']') + "}}";
    CHECK(hear(deep, APP, "t", home));
}
TEST(a_popout_can_close_and_come_forward_and_nothing_else) {
    CHECK(hear_pane("t close", APP, "t", home) == PaneAsk::Close);
    CHECK(hear_pane("t front", APP, "t", home) == PaneAsk::Front);
    CHECK(!hear_pane("t close", "https://evil.example/", "t", home));
    for (const auto& m : {std::string("x close"), std::string("t quit"), std::string("t"), std::string(), message("show", nullptr)}) CHECK_FOR(m, !hear_pane(m, APP, "t", home));
}
TEST(answers_with_data_only) {
    CHECK(answer(3, {{"a", "\"</script>"}}) == R"(window.__stormShell?.(3,true,{"a":"\"</script>"}))");
    CHECK(refusal(3, "Not allowed") == R"(window.__stormShell?.(3,false,"Not allowed"))");
    CHECK(told(4, "click") == R"(window.__stormShell?.(-1,"click",4))");
    const auto s = script("t\"", "https://app.stormcentralwx.com", false), p = pane_script("word");
    CHECK(s.find(R"("t\"")") != s.npos && p.find(R"("word")") != p.npos);
    for (const char* w : {"$PLATFORM", "$TOKEN", "$ORIGIN", "$PLACE", "$TESTS"}) CHECK_FOR(w, s.find(w) == s.npos && p.find(w) == p.npos);
}
