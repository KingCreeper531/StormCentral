// What people have in the Electron app comes along: places, settings and alert rules (its browser's localStorage) and the
// sign-in (a cookie). Both are read from that browser's own files, whatever version wrote them, so nobody has to have had a
// certain version in between. Always from a copy: the old app must find its files as they were, should it come back.
#pragma once
#include "files.h"
#include <variant>
#include <vector>

namespace storm::moving {
struct Item {
    std::string key, value;
    bool operator==(const Item&) const = default;
};
/// A sign-in is a secret: there's no way to print one.
struct Cookie {
    std::string name, value, path;
    bool secure = false, http_only = false;
    enum class SameSite { Unsaid, None, Lax, Strict } same_site = SameSite::Unsaid;
    /// Seconds since 1970; none for one that ends with the browser.
    std::optional<int64_t> expires;
    bool operator==(const Cookie&) const = default;
};

/// There was no such app here, or nothing of this kind in it.
struct Nothing {};
/// There is something, and it can't be read: the person has to be told.
struct Lost { std::string why; };
template <class T> using Kept = std::variant<Nothing, std::vector<T>, Lost>;

/// The old app's browser, in its folder: %APPDATA%\StormCentral.
struct OldApp {
    fs::path dir;

    bool is_there() const;
    /// Takes away what the old app's browser left. Its copies of pages at once, the rest (`all`) once nobody will go back.
    /// By name: the folder has the app's own files too (settings, places of windows, a local database, logs).
    void forget(bool all) const;
    /// Before an installer changes anything: the storage as it is, if there's a place in it; the last four are kept. The
    /// sign-in isn't copied. True when there's a new copy.
    bool keep_copy() const;
    /// Everything one address has kept, and nothing of any other. `origin` as in "https://app.stormcentralwx.com". Where the
    /// place is missing from it, the newest copy that has one stands in.
    Kept<Item> storage(std::string_view origin) const;
    /// The cookies of exactly this site that haven't run out. `temp` is a folder of the app's own for the copy.
    Kept<Cookie> cookies(std::string_view site, const fs::path& temp) const;
};

/// Puts what the old app kept into the page's storage before the page's own code runs, once. Whoever has chosen a place in
/// the new app by then (it couldn't be read the first time) keeps that one.
std::string script(std::string_view origin, const std::vector<Item>& items);
}
