#include "updates.h"
#include "http.h"
#include "sha.h"
#include "win.h"
#include <format>
#include <thread>

namespace storm {
using namespace std::chrono_literals;

namespace {
/// Settings asks when it opens and again from its button; one answer does for both.
constexpr auto FRESH = 60s;

/// Where releases are; a test has its own.
std::string base() {
#ifdef STORM_TESTS
    if (const auto at = win::environment(L"STORM_RELEASES")) return win::narrow(*at);
#endif
    return "https://github.com/" STORM_REPO "/releases";
}

std::expected<std::string, std::string> get(const std::string& url, size_t most) {
#ifdef STORM_TESTS
    constexpr bool https_only = false;
#else
    constexpr bool https_only = true;
#endif
    auto r = http::Client("StormCentral/" STORM_VERSION, https_only).get({.url = url, .headers = {}, .most = most, .patience = 30min, .bring = {}});
    if (!r) return std::unexpected(r.error());
    if (r->status != 200) return std::unexpected(std::format("HTTP {}", r->status));
    return std::move(r->body);
}

bool can_update() {
#ifdef STORM_TESTS
    return true;
#else
    return releases::is_repo(STORM_REPO) && std::string_view(STORM_VERSION) != "0.0.0-dev";
#endif
}
}

Updates::Updates(How how, fs::path dir, const Log& log, Ready ready) : how_(can_update() ? how : How::Not), dir_(std::move(dir)), log_(log), say_(std::move(ready)) {}

void Updates::start() {
    if (how_ != How::Installs) return;
    std::thread([me = shared_from_this()] {
        for (;; std::this_thread::sleep_for(4h)) me->look(false);
    }).detach();
}

Json Updates::status() {
    const auto say = [&](const char* state, const std::string& latest) { return Json{{"state", state}, {"current", STORM_VERSION}, {"latest", latest.empty() ? Json() : Json(latest)}}; };
    if (how_ == How::Not) return say("unsupported", "");
    if (how_ == How::Store) return say("store", "");
    const bool went = look(true);
    const std::lock_guard l(lock_);
    if (ready_) return say("ready", latest_);
    if (downloading_) return say("downloading", latest_);
    if (!went) return say("error", latest_);
    return say("current", latest_.empty() ? STORM_VERSION : latest_);
}

std::optional<fs::path> Updates::ready() {
    const std::lock_guard l(lock_);
    return started_ ? std::nullopt : ready_;
}
void Updates::started() {
    const std::lock_guard l(lock_);
    started_ = true;
}

bool Updates::look(bool asked) {
    {
        const std::lock_guard l(lock_);
        if (ready_ || downloading_ || (asked && looked_ && std::chrono::steady_clock::now() - *looked_ < FRESH)) return true;
        looked_.reset();
    }
    const auto wrong = look_for_installer();
    if (!wrong.empty()) return log_.say("updates: check failed: " + wrong), false;
    const std::lock_guard l(lock_);
    looked_ = std::chrono::steady_clock::now();
    return true;
}

std::string Updates::look_for_installer() {
    const auto text = get(base() + "/latest/download/latest.yml", 64 << 10);
    if (!text) return text.error();
    const auto u = releases::feed(*text, ".exe");
    if (!u) return "the feed can't be read";
    {
        const std::lock_guard l(lock_);
        latest_ = u->version;
        // Two may have asked at the same time.
        if (downloading_ || ready_ || releases::compare(u->version, STORM_VERSION) <= 0) return {};
        downloading_ = true;
    }
    std::thread([me = shared_from_this(), u = *u] {
        fs::path file;
        const auto wrong = me->fetch(u, file);
        {
            const std::lock_guard l(me->lock_);
            me->downloading_ = false;
            if (wrong.empty()) me->ready_ = file;
            else me->looked_.reset();
        }
        if (!wrong.empty()) return me->log_.say(std::format("updates: {} couldn't be downloaded: {}", u.version, wrong));
        me->log_.say(std::format("updates: {} is ready", u.version));
        me->say_(u.version);
    }).detach();
    return {};
}

std::string Updates::fetch(const releases::Update& u, fs::path& to) const {
    to = dir_ / from_utf8(u.file);
    if (const auto have = read_file(to); have && releases::is_intact(*have, u, win::sha512)) return {};
    log_.say("updates: downloading " + u.version);
    const auto bytes = get(std::format("{}/download/v{}/{}", base(), u.version, u.file), 400 << 20);
    if (!bytes) return bytes.error();
    if (!releases::is_intact(*bytes, u, win::sha512)) return "the file isn't the one the feed means";
    std::error_code e;
    fs::remove_all(dir_, e);
    return write_whole(to, *bytes) ? "" : "it can't be written";
}
}
