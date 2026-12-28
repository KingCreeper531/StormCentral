#include "moving.h"
#include "test.h"
#include <algorithm>
#include <cstdlib>
#include <memory>
#include <leveldb/db.h>
#ifdef _WIN32
#include <winsqlite/winsqlite3.h>
#else
#include <sqlite3.h>
#endif

using namespace storm;
using namespace storm::moving;

namespace {
constexpr const char* SITE = "https://app.stormcentralwx.com";

std::string key(const std::string& origin, const std::string& k) { return "_" + origin + '\0' + k; }
std::string narrow(const std::string& s) { return '\1' + s; }
std::string wide(std::u16string_view s) {
    std::string b(1, '\0');
    for (const char16_t c : s) b += static_cast<char>(c & 255), b += static_cast<char>(c >> 8);
    return b;
}

OldApp old(const test::Dir& d) {
    const OldApp app{d.path / "StormCentral"};
    const auto at = app.dir / "Local Storage" / "leveldb";
    fs::create_directories(at);
    leveldb::Options options;
    options.create_if_missing = true;
    leveldb::DB* made = nullptr;
    CHECK(leveldb::DB::Open(options, at.string(), &made).ok());
    const std::unique_ptr<leveldb::DB> db(made);
    const auto put = [&](const std::string& k, const std::string& v) { CHECK(db->Put({}, k, v).ok()); };
    put("VERSION", "1");
    put(key(SITE, narrow("stormcentral:v1")), narrow(R"({"state":{"location":{"name":"Norman"}}})"));
    put(key(SITE, narrow("stormcentral:alerts:v1")), wide(u"Española ✓"));
    put(key(SITE, narrow("stormcentral:queries")), narrow("{}"));
    put(key(SITE, wide(u"ключ")), narrow("caf\xe9"));
    put(key(SITE, "\x07odd"), narrow("neither"));
    put(key(SITE, ""), "");
    put(key("https://app.stormcentralwx.com.evil.example", narrow("stormcentral:v1")), narrow("no"));
    put(key("https://app.stormcentralwx.co", narrow("stormcentral:v1")), narrow("no"));
    put(key(SITE, narrow("gone")), narrow("x"));
    CHECK(db->Delete({}, key(SITE, narrow("gone"))).ok());
    // Into a table, packed as the browser's are.
    db->CompactRange(nullptr, nullptr);
    put(key(SITE, narrow("late")), narrow("still in the log"));
    return app;
}
std::string get(const std::vector<Item>& all, std::string_view k) {
    const auto it = std::ranges::find(all, k, &Item::key);
    return it == all.end() ? "-" : it->value;
}
template <class T> const std::vector<T>* items(const moving::Kept<T>& k) { return std::get_if<std::vector<T>>(&k); }
template <class T> bool lost(const moving::Kept<T>& k) { return std::holds_alternative<Lost>(k); }
template <class T> bool nothing(const moving::Kept<T>& k) { return std::holds_alternative<Nothing>(k); }
}

TEST(reads_what_the_old_browser_kept_for_this_address_only) {
    const test::Dir d;
    const auto kept = old(d).storage(SITE);
    const auto* all = items(kept);
    if (!CHECK(all)) return;
    CHECK(all->size() == 5 && get(*all, "stormcentral:v1") == R"({"state":{"location":{"name":"Norman"}}})" && get(*all, "stormcentral:alerts:v1") == "Española ✓");
    CHECK(get(*all, "ключ") == "café" && get(*all, "late") == "still in the log" && all->back().key == "stormcentral:queries");
}
TEST(leaves_the_old_files_as_they_were) {
    const test::Dir d;
    const auto app = old(d);
    const auto state = [&] {
        std::vector<std::pair<fs::path, std::string>> l;
        for (const auto& f : fs::directory_iterator(app.dir / "Local Storage" / "leveldb")) l.emplace_back(f.path(), *read_file(f.path()));
        std::ranges::sort(l);
        return l;
    };
    const auto before = state();
    (void)app.storage(SITE);
    CHECK(!before.empty() && before == state());
}
TEST(an_older_copy_stands_in_for_a_place_that_is_gone) {
    const test::Dir d;
    const auto app = old(d);
    const auto copies = app.dir / "Storage copies";
    CHECK(!app.keep_copy() && !fs::exists(copies)); // Nobody had chosen a place yet.
    const auto storage = app.dir / "Local Storage" / "leveldb";
    const auto set = [&](const std::string& state) {
        leveldb::DB* made = nullptr;
        CHECK(leveldb::DB::Open({}, storage.string(), &made).ok());
        const std::unique_ptr<leveldb::DB> db(made);
        CHECK(db->Put({}, key(SITE, narrow("stormcentral:v1")), narrow(state)).ok());
    };
    const auto is_tulsa = [&] {
        const auto kept = app.storage(SITE);
        return items(kept) && get(*items(kept), "stormcentral:v1").find("Tulsa") != std::string::npos;
    };
    set(R"({"state":{"location":{"name":"Tulsa","source":"search"}}})");
    CHECK(app.keep_copy() && fs::exists(copies));
    // The app begins anew, as somebody who never chose; then its storage is gone altogether.
    set(R"({"state":{"location":{"name":"Norman","source":"default"}}})");
    CHECK(is_tulsa());
    fs::remove_all(storage);
    CHECK(app.is_there() && is_tulsa() && nothing(app.storage("https://other.example")));
    // One that has a place now is right, whatever the copy says.
    fs::create_directories(storage);
    leveldb::Options options;
    options.create_if_missing = true;
    leveldb::DB* made = nullptr;
    CHECK(leveldb::DB::Open(options, storage.string(), &made).ok());
    delete made;
    set(R"({"state":{"location":{"name":"Omaha"},"placeAsked":true}})");
    CHECK(!is_tulsa());
    // Never more than four, and what isn't one stays as it is.
    for (const char* n : {"1", "2", "3", "4", "5", "mine"}) fs::create_directories(copies / n);
    CHECK(app.keep_copy() && !fs::exists(copies / "1") && !fs::exists(copies / "2") && fs::exists(copies / "5") && fs::exists(copies / "mine"));
}
TEST(says_when_something_is_lost_and_when_nothing_was_there) {
    const test::Dir d;
    const OldApp none{d.path / "none"};
    CHECK(nothing(none.storage(SITE)) && nothing(none.cookies(SITE, d.path)) && !none.is_there());
    const auto app = old(d);
    CHECK(nothing(app.storage("https://other.example")));
    write_whole(app.dir / "Local Storage" / "leveldb" / "CURRENT", "MANIFEST-999999\n");
    CHECK(lost(app.storage(SITE)));
    write_whole(app.dir / "Cookies", "this is no database, but it's long enough to look at");
    CHECK(lost(app.cookies(SITE, d.path)));
}
TEST(brings_the_sign_in_of_this_site_only) {
    const test::Dir d;
    const OldApp app{d.path / "old"};
    fs::create_directories(app.dir / "Network");
    sqlite3* db = nullptr;
    CHECK(sqlite3_open((app.dir / "Network" / "Cookies").string().c_str(), &db) == SQLITE_OK);
    CHECK(sqlite3_exec(db, R"(CREATE TABLE cookies(host_key TEXT, name TEXT, value TEXT, encrypted_value BLOB, path TEXT, expires_utc INTEGER, is_secure INTEGER, is_httponly INTEGER, has_expires INTEGER, samesite INTEGER);
INSERT INTO cookies VALUES('app.stormcentralwx.com','__Host-sc_session','token',x'','/',13445547447284000,1,1,1,1);
INSERT INTO cookies VALUES('app.stormcentralwx.com','old','x',x'','/',13000000000000000,1,1,1,1);
INSERT INTO cookies VALUES('.stormcentralwx.com','wide','x',x'','/',13445547447284000,1,1,1,1);
INSERT INTO cookies VALUES('evil.example','x','x',x'','/',13445547447284000,1,1,1,1);
INSERT INTO cookies VALUES('null.example',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL);
INSERT INTO cookies VALUES('locked.example','x','',x'763130616263','/',13445547447284000,1,1,1,1);)", nullptr, nullptr, nullptr) == SQLITE_OK);
    sqlite3_close(db);
    const auto kept = app.cookies(SITE, d.path);
    const auto* all = items(kept);
    CHECK(all && *all == std::vector{Cookie{"__Host-sc_session", "token", "/", true, true, Cookie::SameSite::Lax, 1'801'073'847}});
    CHECK(lost(app.cookies("https://locked.example", d.path)) && nothing(app.cookies("https://nobody.example", d.path)));
    CHECK(items(app.cookies("https://null.example", d.path)) && !fs::exists(d.path / "old-cookies"));
}
TEST(forgets_the_browser_and_not_the_app) {
    const test::Dir d;
    const auto app = old(d);
    fs::create_directories(app.dir / "Cache");
    for (const char* f : {"settings.json", "window-state.json", "popout-p1.json", "stormcentral.db", "Preferences"}) write_whole(app.dir / f, "x");
    app.forget(false);
    CHECK(!fs::exists(app.dir / "Cache") && app.is_there());
    app.forget(true);
    std::vector<std::string> left;
    for (const auto& f : fs::directory_iterator(app.dir)) left.push_back(f.path().filename().string());
    std::ranges::sort(left);
    CHECK(left == std::vector<std::string>{"popout-p1.json", "settings.json", "stormcentral.db", "window-state.json"});
}
TEST(the_script_carries_any_text) {
    const auto s = moving::script(SITE, {{"a\"</script>", "\u2028${x}`"}});
    CHECK(s.find(R"([["a\"</script>",")") != s.npos && s.find(R"(location.origin!=="https://app.stormcentralwx.com")") != s.npos);
}
