#include "releases.h"
#include "swap.h"
#include "test.h"
#ifdef _WIN32
#include "sha.h"
#endif

using namespace storm;
using namespace storm::releases;

TEST(compares_each_part_as_a_number) {
    CHECK(compare("0.10.0", "0.9.0") > 0 && compare("0.9.0", "0.10.0") < 0 && compare("1.0.0", "0.99.99") > 0 && compare("1.2.1", "1.2") > 0);
    CHECK(compare("0.5.1", "0.5.1") == 0 && compare("v0.6.0", "0.6.0") == 0 && compare("1.2", "1.2.0") == 0 && compare("0.6.0-beta.1", "0.6.0") == 0);
}

namespace {
const std::string REAL = "version: 0.10.0\nfiles:\n  - url: StormCentral-Setup-0.10.0.exe\n    sha512: 3Zg/Mz4Yq3mUAV9kO7n5Wm8b1c5mCq0oV5zvB2l1m1u8JpHqvZfGqD6s0o3rj1kY9n0eXo2QdV0c4wJmM2J2aA==\n    size: 195219330\npath: StormCentral-Setup-0.10.0.exe\nsha512: 3Zg/Mz4Yq3mUAV9kO7n5Wm8b1c5mCq0oV5zvB2l1m1u8JpHqvZfGqD6s0o3rj1kY9n0eXo2QdV0c4wJmM2J2aA==\nreleaseDate: '2026-12-25T15:40:02.013Z'\n";
std::string changed(std::string_view from, std::string_view to) {
    std::string s = REAL;
    for (size_t at = 0; (at = s.find(from, at)) != s.npos; at += to.size()) s.replace(at, from.size(), to);
    return s;
}
}
TEST(reads_the_feed_the_old_app_reads) {
    const auto u = feed(REAL, ".exe");
    CHECK(u && u->version == "0.10.0" && u->file == "StormCentral-Setup-0.10.0.exe" && u->size == 195219330 && u->sha512.size() == 64);
    CHECK(feed(changed("\n", "\r\n"), ".exe")->file == u->file);
    CHECK(!feed(REAL, ".AppImage"));
    CHECK(!feed(changed("url: Storm", "url: ../../x/Storm"), ".exe") && !feed(changed("url: Storm", "url: https://evil.example/Storm"), ".exe"));
    CHECK(!feed(changed("version: 0.10.0", "version: ../x"), ".exe") && !feed(changed("version: 0.10.0", "version: 0..1"), ".exe"));
    CHECK(!feed(changed("sha512: 3Zg", "sha512: "), ".exe") && !feed("Not Found", ".exe") && !feed("", ".exe"));
    // The first of two: what belongs to the second doesn't count.
    const auto two = feed("version: 1.0.0\nfiles:\n  - url: a.exe\n    size: 1\n    sha512: " + std::string(86, 'A') + "==\n  - url: b.exe\n    size: 2\n", ".exe");
    CHECK(two && two->file == "a.exe" && two->size == 1);
}
TEST(a_file_must_be_the_one_the_feed_means) {
#ifdef _WIN32
    const auto sum = win::sha512;
    CHECK(sum("abc").starts_with("\xdd\xaf\x35\xa1\x93\x61\x7a\xba") && sum("abc").size() == 64);
#else
    const auto sum = [](std::string_view s) { return std::string(64 - s.size(), 'x') + std::string(s); };
#endif
    const Update u{"1.0.0", "a.exe", sum("abc"), 3};
    CHECK(is_intact("abc", u, sum) && !is_intact("abd", u, sum) && !is_intact("abcd", u, sum));
    CHECK(is_repo("KingCreeper531/StormCentral"));
    for (const char* bad : {"", "a", "a/b/c", "a/../b", "../b", "a/b?x", "a b/c"}) CHECK_FOR(bad, !is_repo(bad));
}

namespace {
void app(const fs::path& d, std::string_view what) { write_whole(d / "app.exe", what); }
std::string is(const fs::path& d) { return read_file(d / "app.exe").value_or(""); }
Folders folders(const test::Dir& d) { return Folders::beside(d.path / "storm.central", "app.exe"); }
}
TEST(takes_the_place_and_keeps_the_old_one) {
    const test::Dir d;
    const auto f = folders(d);
    app(f.dir, "old");
    write_whole(f.dir / "big.pak", "x");
    app(f.fresh, "new");
    CHECK(f.swap(1) && is(f.dir) == "new" && is(f.previous) == "old" && !fs::exists(f.dir / "big.pak") && !fs::exists(f.fresh));
    // And once more: the one before the last goes.
    app(f.fresh, "newer");
    CHECK(f.swap(1) && is(f.dir) == "newer" && is(f.previous) == "new");
}
TEST(goes_back) {
    const test::Dir d;
    const auto f = folders(d);
    app(f.dir, "old");
    app(f.fresh, "new");
    CHECK(f.swap(1) && f.back(1) && is(f.dir) == "old" && !fs::exists(f.previous) && !fs::exists(f.fresh));
    CHECK(!f.back(1) && is(f.dir) == "old");
}
TEST(works_where_nothing_was) {
    const test::Dir d;
    const auto f = folders(d);
    app(f.fresh, "new");
    CHECK(f.swap(1) && is(f.dir) == "new" && !fs::exists(f.previous));
}
TEST(a_new_one_that_isnt_whole_changes_nothing) {
    const test::Dir d;
    const auto f = folders(d);
    app(f.dir, "old");
    CHECK(!f.swap(1));
    app(f.fresh, "");
    CHECK(!f.swap(1) && is(f.dir) == "old");
}
TEST(a_cut_at_any_moment_leaves_an_app) {
    {   // Between the two renames.
        const test::Dir d;
        const auto f = folders(d);
        app(f.previous, "old");
        app(f.fresh, "new");
        CHECK(f.mend() == true && is(f.dir) == "new");
    }
    {   // The new one was lost: the old one comes back.
        const test::Dir d;
        const auto f = folders(d);
        app(f.previous, "old");
        fs::create_directories(f.dir);
        CHECK(f.mend() == true && is(f.dir) == "old" && f.mend() == false);
    }
    // Nothing at all is said, not hidden.
    CHECK(!folders(test::Dir()).mend().has_value());
}
