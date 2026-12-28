#include "address.h"
#include "test.h"

using namespace storm;
using namespace storm::address;

TEST(takes_https_and_makes_a_plain_http_one_https) {
    CHECK(outside("https://www.khou.com/article/1?x=1#a") == "https://www.khou.com/article/1?x=1#a");
    CHECK(outside("http://www.khou.com/article/1") == "https://www.khou.com/article/1");
}
TEST(refuses_everything_else) {
    for (const char* a : {"javascript:alert(1)", "file:///etc/passwd", "data:text/html,x", "stormcentral://x", "http://www.khou.com:8080/", "https://user:pw@www.khou.com/", "mailto:a@example.com", "not a url", ""}) CHECK_FOR(a, !outside(a));
    CHECK(!outside("https://example.com/" + std::string(4000, 'a')));
}
TEST(refuses_this_computer_and_the_home_network) {
    for (const std::string h : {"localhost", "app.localhost", "127.0.0.1", "127.1", "0x7f.1", "2130706433", "0.0.0.0", "10.0.0.4", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "[::1]", "[::]", "[fe80::1]", "[fd00::1]", "[::ffff:127.0.0.1]", "[::ffff:8.8.8.8]", "router", "printer.local", "PRINTER.LOCAL.", "nas.home.arpa", "x.internal"}) {
        CHECK_FOR(h, !outside("https://" + h + "/"));
        CHECK_FOR(h, !outside_may_load("https://" + h + "/a.js"));
    }
    for (const std::string h : {"172.32.0.1", "11.0.0.1", "8.8.8.8", "fdic.gov", "[2606:4700::1111]", "[2606:4700:1:2:3:4:5:6]", "[2606:4700:1:2:3:4:5::]", "localhost.example.com"}) CHECK_FOR(h, outside("https://" + h + "/"));
}
TEST(an_outside_page_loads_https_only) {
    for (const char* a : {"https://cdn.example.com/a.js", "wss://live.example.com/", "data:image/png;base64,AA", "blob:https://example.com/1"}) CHECK_FOR(a, outside_may_load(a));
    for (const char* a : {"http://example.com/a.js", "http://127.0.0.1:3111/api/account", "ws://127.0.0.1:3111/", "file:///etc/passwd", "chrome://settings", "edge://settings", "devtools://x"}) CHECK_FOR(a, !outside_may_load(a));
}
TEST(sets_the_site_apart_and_spells_out_a_look_alike) {
    CHECK(parts("https://www.khou.com/article/1?x=1") == Parts{"www.khou.com", "/article/1?x=1"});
    CHECK(parts("https://www.khou.com/") == Parts{"www.khou.com", ""});
    CHECK(parts("https://www.khou.com:8443/")->host == "www.khou.com:8443");
    CHECK(parts("https://khоu.com/")->host.starts_with("xn--"));
}
TEST(copies_what_it_knows_of_a_request) {
    CHECK(outside_request(parse(R"({"url":"https://www.khou.com/a","bar":"#101C34","lang":"es","preload":"x"})")) == OutsideRequest{"https://www.khou.com/a", "#101C34", true});
    CHECK(outside_request(parse(R"({"url":"https://www.khou.com/a","bar":"red;}</style>","lang":"xx"})")) == OutsideRequest{"https://www.khou.com/a", {}, false});
    for (const char* bad : {"null", "\"https://www.khou.com/\"", "{}", R"({"url":"file:///x"})", R"({"url":7})", "{"}) CHECK_FOR(bad, !outside_request(parse(bad)));
}
TEST(knows_its_own_pages) {
    const auto home = *Home::of("https://app.stormcentralwx.com", "https://stormcentral.vercel.app");
    CHECK(home.has("https://app.stormcentralwx.com/?mode=severe") && home.has("https://stormcentral.vercel.app/"));
    CHECK(home.is_main("https://app.stormcentralwx.com/x") && !home.is_main("https://stormcentral.vercel.app/"));
    CHECK(home.url() == "https://app.stormcentralwx.com/" && home.origin() == "https://app.stormcentralwx.com");
    for (const char* a : {"http://app.stormcentralwx.com/", "https://app.stormcentralwx.com.evil.example/", "https://app.stormcentralwx.com:8443/", "https://stormcentralwx.com/", "about:blank", "data:text/html,x", "null", ""}) CHECK_FOR(a, !home.has(a));
    CHECK(!Home::of("not an address"));
}
TEST(knows_a_popout_by_its_address) {
    const auto home = *Home::of("https://app.stormcentralwx.com");
    const auto key = [&](const std::string& p) { return popout_key(home, "https://app.stormcentralwx.com" + p); };
    CHECK(key("/pro-window?view=p2&ws=1") == "p2");
    CHECK(key("/pro-window?view=panel") == "panel");
    CHECK(key("/broadcast?desk=abc") == "picture");
    for (const char* p : {"/pro-window?view=../x", "/pro-window?view=p0", "/pro-window?view=p10", "/pro-window", "/broadcast", "/broadcast/desk?desk=a", "/?view=p2"}) CHECK_FOR(p, !key(p));
    CHECK(!popout_key(home, "https://evil.example/pro-window?view=p2"));
}
TEST(the_browser_gets_only_what_is_for_it) {
    CHECK(for_browser("https://a.example/") && for_browser("mailto:a@example.com"));
    for (const char* a : {"file:///C:/Windows/System32/calc.exe", "ms-settings:", "javascript:1", "stormcentral://x", "x"}) CHECK_FOR(a, !for_browser(a));
    CHECK(!https("https://user:pw@example.com/"));
    CHECK(!https("http://example.com/"));
}
