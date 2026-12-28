#include "swap.h"
#include <algorithm>
#include <chrono>
#include <thread>

namespace storm {
namespace {
template <class F> std::error_code again(int tries, F f) {
    std::error_code e;
    for (int i = 0; i < tries; i++) {
        if (i) std::this_thread::sleep_for(std::chrono::milliseconds(500));
        e.clear();
        f(e);
        if (!e) break;
    }
    return e;
}
std::error_code gone(int tries, const fs::path& d) {
    return again(tries, [&](std::error_code& e) { fs::remove_all(d, e); });
}
std::error_code move(int tries, const fs::path& from, const fs::path& to) {
    return again(tries, [&](std::error_code& e) { fs::rename(from, to, e); });
}
bool is_there(const fs::path& d) {
    std::error_code e;
    return fs::exists(d, e);
}
Folders::Done done(std::error_code e) { return e ? Folders::Done(std::unexpected(e.message())) : Folders::Done(); }
}

Folders Folders::beside(const fs::path& dir, const fs::path& program) {
    const auto with = [&](const char* end) { fs::path p = dir; p += end; return p; };
    return {dir, with(".new"), with(".previous"), program};
}

bool Folders::is_app(const fs::path& d) const {
    std::error_code e;
    const auto size = fs::file_size(d / program, e);
    return !e && size > 0;
}

Folders::Done Folders::swap(int tries) const {
    if (!is_app(fresh)) return std::unexpected("the new version isn't whole");
    if (is_there(dir)) {
        // Rests without a program are nothing to go back to.
        const bool app = is_app(dir);
        if (const auto e = gone(tries, app ? previous : dir)) return done(e);
        if (app)
            if (const auto e = move(tries, dir, previous)) return done(e);
    }
    const auto e = move(tries, fresh, dir);
    if (e && is_there(previous))
        if (const auto worse = move(std::max(tries, 20), previous, dir)) return done(worse);
    return done(e);
}

Folders::Done Folders::back(int tries) const {
    if (!is_app(previous)) return std::unexpected("there's nothing to go back to");
    if (const auto e = gone(tries, fresh)) return done(e);
    if (is_there(dir))
        if (const auto e = move(tries, dir, fresh)) return done(e);
    if (const auto e = move(tries, previous, dir)) {
        (void)move(1, fresh, dir);
        return done(e);
    }
    (void)gone(1, fresh);
    return {};
}

std::expected<bool, std::string> Folders::mend() const {
    if (is_app(dir)) return false;
    const fs::path* from = is_app(fresh) ? &fresh : is_app(previous) ? &previous : nullptr;
    if (!from) return std::unexpected("no version is left");
    if (const auto e = gone(1, dir)) return std::unexpected(e.message());
    if (const auto e = move(1, *from, dir)) return std::unexpected(e.message());
    return true;
}
}
