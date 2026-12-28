// What only Windows can say.
#include "http.h"
#include "install.h"
#include "notes.h"
#include "picture.h"
#include "registry.h"
#include "test.h"
#include "win.h"
#include "words.h"
#include <objbase.h>
#include <winrt/Windows.Data.Xml.Dom.h>

using namespace storm;

/// Without the app's own words.
const Words& storm::words() {
    static const Words w{};
    return w;
}

TEST(a_warning_stays_and_no_words_become_markup) {
    bridge::Note n{1, "A & B </text><x>", "\"1\"", "t", false, true};
    const auto x = toast_xml(n, "OK");
    CHECK(x.find(R"(scenario="reminder")") != x.npos && x.find("A &amp; B &lt;/text&gt;&lt;x&gt;") != x.npos && x.find("dismiss") != x.npos);
    winrt::Windows::Data::Xml::Dom::XmlDocument d;
    d.LoadXml(winrt::to_hstring(x));
    n.silent = true, n.stays = false;
    const auto q = toast_xml(n, "OK");
    CHECK(q.find(R"(silent="true")") != q.npos && q.find("reminder") == q.npos);
}
TEST(unpacks_the_apps_own_icons_and_no_others) {
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    const auto png = read_file(fs::path(STORM_ROOT) / "desktop/assets/tray@2x.png").value_or("");
    for (const UINT size : {16u, 20u, 32u, 48u}) {
        const auto i = icon_of(png, size);
        ICONINFO is{};
        BITMAP b{};
        if (!CHECK(i && GetIconInfo(i.get(), &is))) continue;
        CHECK(GetObjectW(is.hbmColor, sizeof b, &b) && b.bmWidth == static_cast<LONG>(size) && b.bmBitsPixel == 32);
        DeleteObject(is.hbmColor), DeleteObject(is.hbmMask);
    }
    CHECK(!icon_of("no picture", 16) && !icon_of("", 16) && !icon_of(png.substr(0, 40), 16) && !icon_of(png, 0));
}
TEST(windows_mends_a_cut_swap_at_the_next_sign_in) {
    const test::Dir d;
    for (const bool fresh : {true, false}) {
        const auto f = Folders::beside(d.path / (fresh ? "one app" : "other app"), install::PROGRAM);
        write_whole(f.previous / install::PROGRAM, "old");
        if (fresh) write_whole(f.fresh / install::PROGRAM, "new");
        for (int i = 0; i < 2; i++) CHECK(win::run(L"C:\\Windows\\System32\\cmd.exe", install::mend_line(f), win::Show::No) == 0u && read_file(f.dir / install::PROGRAM) == (fresh ? "new" : "old"));
    }
}
TEST(keeps_things_in_the_registry) {
    const std::wstring key = L"Software\\StormCentralTest";
    CHECK(registry::set(key, L"a", L"niño ✓") && registry::set(key, L"n", DWORD{7}) && registry::set(key, L"empty", L""));
    CHECK(registry::text(key, L"a") == L"niño ✓" && registry::number(key, L"n") == 7u && !registry::text(key, L"n") && !registry::number(key, L"a") && registry::text(key, L"empty") == L"");
    CHECK(registry::texts(key).size() == 2);
    registry::remove(key, L"a");
    CHECK(!registry::text(key, L"a"));
    registry::remove_all(key);
    CHECK(!registry::number(key, L"n") && registry::texts(key).empty());
}
TEST(turns_text_into_windows_and_back) {
    for (const std::string s : {"", "niño ✓ 🌪", "C:\\Users\\Ñandú"}) CHECK_FOR(s, win::narrow(win::wide(s)) == s);
    CHECK(to_utf8(L"Ñ\xd800x") == "Ñ\xef\xbf\xbdx" && from_utf8("Ñandú 🌪").wstring() == L"Ñandú \xd83c\xdf2a");
    CHECK(win::quoted(L"C:\\a b\\") == L"\"C:\\a b\\\\\"" && win::random_word().size() == 32 && win::random_word() != win::random_word());
}
TEST(asks_for_nothing_that_isnt_encrypted) {
    const http::Client c("test");
    CHECK(!c.get({.url = "http://example.com/", .headers = {}, .most = 1000, .bring = {}}) && !c.get({.url = "not an address", .headers = {}, .most = 1000, .bring = {}}));
    CHECK(!c.get({.url = "https://example.com/", .headers = {{"A", "b\r\nCookie: c"}}, .most = 1000, .bring = {}}));
}
