// The page put away while the window is closed to the tray, and the browser with it. The page's own checks go on in a small
// engine (watch/) meanwhile. Only a page that left a note of what to watch is put away; when anything about it fails it comes
// back, out of sight, and watches as before.
#pragma once
#include "bridge.h"
#include "loop.h"
#include "told.h"
#include "watcher.h"
#include <mutex>

namespace storm {
/// What the page's storage lacks: written down at once, by whichever thread hears of it.
class Told {
public:
    explicit Told(fs::path file) : file_(std::move(file)), kept_(told::from_json(parse(read_file(file_).value_or("")))) {}
    bool keep(const std::string& key, const std::optional<std::string>& value);
    void forget();
    std::optional<std::string> script(std::string_view origin) const;

private:
    fs::path file_;
    mutable std::mutex lock_;
    told::Kept kept_;
};

class Rest {
public:
    enum class Now {
        /// The page watches.
        No,
        /// The watcher is starting, the page still there.
        Soon,
        /// The page is away.
        Yes,
    };
    Rest(fs::path told_file, const Log& log, Loop::To to) : told(std::make_shared<Told>(std::move(told_file))), log_(log), to_(std::move(to)) {}
    ~Rest() { end(); }

    Now now() const { return now_; }
    /// The window has been out of sight for a while; only the last such word counts.
    uint64_t next_turn() { return ++turn_; }
    bool is_turn(uint64_t t) const { return t == turn_; }

    void start(watch::From from);
    void away() { now_ = Now::Yes; }
    /// From here on the page watches.
    void end();
    /// None while it doesn't watch.
    std::optional<std::chrono::milliseconds> silent() const { return watcher_ && now_ == Now::Yes ? std::optional(watcher_->silent()) : std::nullopt; }

    /// Notifications still on the screen, the page's and the watcher's.
    struct Showing {
        bridge::Note note;
        uint64_t at;
    };
    const std::map<uint64_t, Showing>& showing() const { return showing_; }
    void shown(const bridge::Note& n);
    void gone(uint64_t id);
    /// The watcher's notifications have numbers that no page's have.
    uint64_t next_note() { return ++count_; }

    const std::shared_ptr<Told> told;
    /// Until the next start the page does it itself.
    bool failed = false;
    /// Where the page was.
    std::string at;

private:
    Log log_;
    Loop::To to_;
    std::unique_ptr<watch::Watcher> watcher_;
    /// Set when the page watches again: what the watcher still says then is out of date.
    std::shared_ptr<std::atomic<bool>> over_;
    Now now_ = Now::No;
    uint64_t turn_ = 0, count_ = uint64_t{1} << 52;
    std::map<uint64_t, Showing> showing_;
};
}
