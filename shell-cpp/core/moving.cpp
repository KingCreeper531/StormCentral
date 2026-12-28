#include "moving.h"
#include "address.h"
#include "json.h"
#include "utf8.h"
#include <algorithm>
#include <format>
#include <helpers/memenv/memenv.h>
#include <leveldb/db.h>
#include <leveldb/env.h>
#ifdef _WIN32
// Windows has SQLite itself, and keeps it up to date.
#include <winsqlite/winsqlite3.h>
#else
#include <sqlite3.h>
#endif

namespace storm::moving {
namespace {
fs::path storage_dir(const fs::path& dir) { return dir / "Local Storage" / "leveldb"; }
std::optional<fs::path> cookies_file(const fs::path& dir) {
    std::error_code e;
    for (const fs::path& f : {dir / "Network" / "Cookies", dir / "Cookies"})
        if (fs::is_regular_file(f, e)) return f;
    return {};
}

/// How that browser writes text: a byte that says which way, then Latin-1 or UTF-16.
std::optional<std::string> text(std::string_view bytes) {
    if (bytes.empty()) return {};
    const char kind = bytes.front();
    bytes.remove_prefix(1);
    if (kind == 1) return utf8::from_latin1(bytes);
    if (kind == 0 && bytes.size() % 2 == 0) return utf8::from_utf16le(bytes);
    return {};
}

/// Goes over the files of a folder, without the lock a running browser holds. Why it stopped, if it had to.
template <class F> std::string each_file(const fs::path& dir, F f) {
    std::error_code e;
    fs::directory_iterator all(dir, e);
    for (; !e && all != fs::directory_iterator(); all.increment(e))
        if (all->is_regular_file(e) && all->path().filename() != "LOCK" && !f(all->path())) return "copy: a file can't be read";
    return e ? "copy: " + e.message() : "";
}

struct CloseBase { void operator()(sqlite3* db) const { sqlite3_close(db); } };
struct CloseAsk { void operator()(sqlite3_stmt* s) const { sqlite3_finalize(s); } };

/// A folder for the copy, gone when it has been read.
struct Copied {
    fs::path dir;
    explicit Copied(fs::path at) : dir(std::move(at)) { clear(), fs::create_directories(dir, e); }
    ~Copied() { clear(); }
    Copied(const Copied&) = delete;
    Copied& operator=(const Copied&) = delete;

private:
    std::error_code e;
    void clear() { fs::remove_all(dir, e); }
};

Kept<Item> read_storage(const fs::path& from, std::string_view origin) {
    // The copy is in memory: LevelDB opens files by names in the system's old encoding otherwise, and tidies up what it opens.
    const std::unique_ptr<leveldb::Env> memory(leveldb::NewMemEnv(leveldb::Env::Default()));
    const auto wrong = each_file(from, [&](const fs::path& f) {
        const auto bytes = read_file(f);
        return bytes && leveldb::WriteStringToFile(memory.get(), *bytes, "/old/" + to_utf8(f.filename())).ok();
    });
    if (!wrong.empty()) return Lost{wrong};
    leveldb::Options options;
    options.env = memory.get();
    leveldb::DB* opened = nullptr;
    const auto s = leveldb::DB::Open(options, "/old", &opened);
    const std::unique_ptr<leveldb::DB> db(opened);
    if (!s.ok()) return Lost{"open: " + s.ToString()};

    const std::string ours = "_" + std::string(origin) + '\0';
    std::vector<Item> all;
    const std::unique_ptr<leveldb::Iterator> it(db->NewIterator({}));
    for (it->Seek(ours); it->Valid() && it->key().starts_with(ours); it->Next()) {
        const auto k = it->key(), v = it->value();
        auto key = text({k.data() + ours.size(), k.size() - ours.size()}), value = text({v.data(), v.size()});
        if (key && value) all.push_back({std::move(*key), std::move(*value)});
    }
    if (!it->status().ok()) return Lost{"read: " + it->status().ToString()};
    if (all.empty()) return Nothing{};
    // What the app would fetch again goes last: should there not be room for all of it, that's what stays behind.
    std::ranges::stable_sort(all, {}, [](const Item& i) { return std::pair(i.key.starts_with("stormcentral:feed:") || i.key == "stormcentral:queries", i.value.size()); });
    return all;
}

Kept<Cookie> read_cookies(const fs::path& file, const std::string& host) {
    sqlite3* opened = nullptr;
    const int code = sqlite3_open_v2(to_utf8(file).c_str(), &opened, SQLITE_OPEN_READONLY, nullptr);
    const std::unique_ptr<sqlite3, CloseBase> db(opened);
    const auto lost = [&](std::string_view what) { return Lost{std::format("{}: {}", what, sqlite3_errmsg(db.get()))}; };
    if (code != SQLITE_OK) return lost("open");
    sqlite3_stmt* made = nullptr;
    sqlite3_prepare_v2(db.get(), "SELECT name, value, path, is_secure, is_httponly, samesite, has_expires, expires_utc, length(encrypted_value) FROM cookies WHERE host_key = ?1", -1, &made, nullptr);
    const std::unique_ptr<sqlite3_stmt, CloseAsk> ask(made);
    if (!ask || sqlite3_bind_text(ask.get(), 1, host.data(), static_cast<int>(host.size()), SQLITE_STATIC) != SQLITE_OK) return lost("read");

    const auto words = [&](int column) {
        const auto* s = reinterpret_cast<const char*>(sqlite3_column_text(ask.get(), column));
        return s ? std::string(s, static_cast<size_t>(sqlite3_column_bytes(ask.get(), column))) : std::string();
    };
    const auto number = [&](int column) { return sqlite3_column_int64(ask.get(), column); };
    std::vector<Cookie> all;
    int locked = 0, step;
    while ((step = sqlite3_step(ask.get())) == SQLITE_ROW) {
        using enum Cookie::SameSite;
        const auto site = number(5);
        Cookie c{words(0), words(1), words(2), number(3) != 0, number(4) != 0, site == 0 ? None : site == 1 ? Lax : site == 2 ? Strict : Unsaid, {}};
        // That browser counts microseconds since 1601.
        if (number(6)) c.expires = number(7) / 1'000'000 - 11'644'473'600;
        if (c.expires && *c.expires <= static_cast<int64_t>(now())) continue;
        if (c.value.empty() && number(8) > 0) locked++;
        else all.push_back(std::move(c));
    }
    if (step != SQLITE_DONE) return lost("read");
    if (!all.empty()) return all;
    // It never encrypted them; should a build have done so, only that build can read them.
    if (locked) return Lost{std::format("{} encrypted", locked)};
    return Nothing{};
}
}

bool OldApp::is_there() const {
    std::error_code e;
    return fs::is_directory(storage_dir(dir), e) || cookies_file(dir);
}

void OldApp::forget(bool all) const {
    constexpr const char* copies[] = {"Cache", "Code Cache", "GPUCache", "GPUPersistentCache", "DawnCache", "DawnGraphiteCache", "DawnWebGPUCache", "Service Worker", "Shared Dictionary", "blob_storage", "Crashpad", "component_crx_cache"};
    constexpr const char* rest[] = {
        "Local Storage", "Session Storage", "IndexedDB", "WebStorage", "Network", "Cookies", "Cookies-journal", "Trust Tokens", "Trust Tokens-journal", "DIPS", "DIPS-wal", "DIPS-shm", "SharedStorage", "Preferences", "Local State", "Network Persistent State",
        "TransportSecurity", "Dictionaries", "declarative_performance_observer.db", "declarative_performance_observer.db-journal", "lockfile", "DevToolsActivePort",
    };
    std::error_code e;
    for (const char* name : copies) fs::remove_all(dir / name, e);
    if (all)
        for (const char* name : rest) fs::remove_all(dir / name, e);
}

Kept<Item> OldApp::storage(std::string_view origin) const {
    std::error_code e;
    const auto from = storage_dir(dir);
    return fs::is_directory(from, e) ? read_storage(from, origin) : Nothing{};
}

Kept<Cookie> OldApp::cookies(std::string_view site, const fs::path& temp) const {
    const auto file = cookies_file(dir);
    const auto host = address::parts(site);
    if (!file || !host) return Nothing{};
    const Copied copied(temp / "old-cookies");
    const auto wrong = each_file(file->parent_path(), [&](const fs::path& f) {
        std::error_code e;
        return !to_utf8(f.filename()).starts_with("Cookies") || fs::copy_file(f, copied.dir / f.filename(), e);
    });
    if (!wrong.empty()) return Lost{wrong};
    return read_cookies(copied.dir / "Cookies", host->host);
}

std::string script(std::string_view origin, const std::vector<Item>& items) {
    Json all = Json::array();
    for (const auto& i : items) all.push_back(Json::array({i.key, i.value}));
    return std::format(
        R"((()=>{{if(window.top!==window||location.origin!=={0})return;
const mark="stormcentral:from-electron",say=(n,lost)=>Object.defineProperty(window,"__stormMoved",{{value:{{n,lost}}}});
if(localStorage.getItem(mark)!=null)return say(-1,[]);
const all={1};
try{{const s=JSON.parse(localStorage.getItem("stormcentral:v1")||"null");if(s&&s.state&&s.state.placeAsked){{localStorage.setItem(mark,"kept");return say(-1,[])}}}}catch{{}}
let n=0;const lost=[];
for(const[k,v]of all)try{{localStorage.setItem(k,v);n++}}catch{{lost.push(k)}}
try{{localStorage.setItem(mark,String(Date.now()))}}catch{{}}
say(n,lost.filter(k=>!/^stormcentral:(feed:|queries$)/.test(k)))}})();)",
        say(Json(origin)), say(all));
}
}
