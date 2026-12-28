#include "watcher.h"
#include "address.h"
#include "engine.h"
#include "files.h"
#include "utf8.h"
#include <algorithm>
#include <cmath>
#include <condition_variable>
#include <deque>
#include <limits>
#include <mutex>
#include <set>
#include <variant>
#ifdef _WIN32
#include <windows.h>
#endif

namespace storm::watch {
using namespace std::chrono_literals;
using Clock = std::chrono::steady_clock;

namespace {
/// More than the checks ever need: past it the engine says so, and the page comes back.
constexpr size_t MEMORY = 192 << 20;
constexpr size_t STACK = 1 << 20;
/// Not more at a time, however slow the network is.
constexpr int AT_ONCE = 48;

struct Answered {
    int id;
    std::optional<Answer> answer;
};
struct Gone {
    std::string tag;
};
using Heard = std::variant<Answered, Gone>;
}

/// What other threads tell the watcher. It outlives the watcher for as long as a question is on its way.
class Inbox {
public:
    void put(Heard h) {
        const std::lock_guard l(lock_);
        all_.push_back(std::move(h));
        came_.notify_one();
    }
    void stop() {
        stopped = true;
        const std::lock_guard l(lock_);
        came_.notify_one();
    }
    std::deque<Heard> wait(std::chrono::milliseconds most) {
        std::unique_lock l(lock_);
        came_.wait_for(l, most, [&] { return stopped || !all_.empty(); });
        return std::exchange(all_, {});
    }

    std::atomic<bool> stopped = false;
    std::atomic<int> busy = 0;
    /// When the watcher last went round.
    std::atomic<Clock::time_point> alive = Clock::now();

private:
    std::mutex lock_;
    std::condition_variable came_;
    std::deque<Heard> all_;
};

bool may_ask(std::string_view url, std::string_view site) {
    const auto o = address::origin(url);
    return o && (o->starts_with("https://") || o == address::origin(site));
}

namespace {
#ifdef _WIN32
/// As `Date.getTimezoneOffset`, for the moment `ms`: the engine has today's difference to UTC for every day.
double minutes_west(double ms) {
    constexpr double most = 8.64e15;
    if (!(std::abs(ms) <= most)) return std::numeric_limits<double>::quiet_NaN();
    const auto ticks = (static_cast<int64_t>(ms) + 11'644'473'600'000) * 10'000;
    ULARGE_INTEGER at{};
    at.QuadPart = static_cast<uint64_t>(ticks);
    const FILETIME f{at.LowPart, at.HighPart};
    FILETIME back{};
    SYSTEMTIME utc{}, local{};
    if (ticks < 0 || !FileTimeToSystemTime(&f, &utc) || !SystemTimeToTzSpecificLocalTimeEx(nullptr, &utc, &local) || !SystemTimeToFileTime(&local, &back)) return std::numeric_limits<double>::quiet_NaN();
    const ULARGE_INTEGER there{.u = {back.dwLowDateTime, back.dwHighDateTime}};
    return std::round(static_cast<double>(ticks - static_cast<int64_t>(there.QuadPart)) / 600'000'000.0);
}
#endif

/// Lives on the watcher's own thread.
class Run {
public:
    Run(From from, std::shared_ptr<Around> around, std::shared_ptr<Inbox> inbox)
        : from_(std::move(from)), around_(std::move(around)), inbox_(std::move(inbox)),
          // One turn that never ends would leave the app deaf: it's cut off, and the page comes back. Asked to end, a turn is
          // let finish: between a notification and the note of it nothing may break off.
          engine_(MEMORY, STACK, [this] { return Clock::now() - turn_ > (inbox_->stopped ? 2s : 60s); }) {}

    void go() {
        give();
        engine_.run(std::exchange(from_.script, {}));
        if (!engine_.is_true(engine_.call("start", engine_.text(from_.site), engine_.text(say(Json(from_.saved)))))) throw std::runtime_error("the page left nothing to watch by");
        around_->ready();
        while (!inbox_->stopped) {
            turn_ = Clock::now();
            // What was promised, then what is due, then what that promised.
            engine_.jobs();
            const double sleep = engine_.as_number(engine_.call("turn"));
            engine_.jobs();
            inbox_->alive = Clock::now();
            // Never longer than a few seconds: after the computer slept, the time of day is what counts.
            for (auto& h : inbox_->wait(std::chrono::milliseconds(static_cast<int>(std::clamp(sleep, 1.0, 5000.0))))) {
                if (const auto* gone = std::get_if<Gone>(&h)) forget(gone->tag);
                else answered(std::get<Answered>(h));
            }
        }
    }

private:
    void answered(const Answered& a) {
        if (dropped_.erase(a.id)) return;
        turn_ = Clock::now();
        const Answer none;
        const Answer& is = a.answer ? *a.answer : none;
        engine_.call("answered", engine_.number(a.id), a.answer ? engine_.number(is.status) : engine_.null(), engine_.text(is.headers), engine_.text(is.body));
        engine_.jobs();
    }

    void ask(int id, const std::string& url, const std::string& headers) {
        if (!may_ask(url, from_.site) || inbox_->busy >= AT_ONCE) {
            around_->log("a question that isn't asked");
            return inbox_->put(Answered{id, {}});
        }
        Question q{url, {}, address::origin(url) == address::origin(from_.site) ? from_.cookie : ""};
        const Json asked = parse(headers);
        if (asked.is_object())
            for (const auto& [k, v] : asked.items())
                if (const auto* s = text_of(v)) q.headers[k] = *s;
        inbox_->busy++;
        try {
            // On its own, since it may outlast the watcher: it holds what it needs.
            std::thread([id, q = std::move(q), around = around_, inbox = inbox_] {
                auto answer = around->ask(q);
                inbox->busy--;
                inbox->put(Answered{id, std::move(answer)});
            }).detach();
        } catch (const std::system_error&) {
            inbox_->busy--;
            inbox_->put(Answered{id, {}});
        }
    }

    bool notify(const std::string& text) {
        const Json n = parse(text);
        if (!n.is_object() || !around_->notify(n)) return false;
        const auto tag = text_or(field(n, "tag"));
        forget(tag);
        from_.showing.push_back({{"tag", tag}, {"title", text_or(field(n, "title"))}, {"body", text_or(field(n, "body"))}, {"at", now_ms()}});
        return true;
    }
    void forget(const std::string& tag) {
        std::erase_if(from_.showing, [&](const Json& n) { return text_or(field(n, "tag")) == tag; });
    }

    /// `host` in src/native/desktop/host.ts.
    void give() {
        const auto on = [&](const char* name, auto f) {
            engine_.give("host", name, [f](Engine& e, const Args& a) {
                if constexpr (std::is_void_v<decltype(f(a))>) return f(a), e.null();
                else if constexpr (std::is_same_v<decltype(f(a)), bool>) return e.boolean(f(a));
                else if constexpr (std::is_same_v<decltype(f(a)), double>) return e.number(f(a));
                else return e.text(f(a));
            });
        };
        on("ask", [this](const Args& a) { ask(a.id(0), a.text(1), a.text(2)); });
        on("drop", [this](const Args& a) { dropped_.insert(a.id(0)); });
        on("keep", [this](const Args& a) { around_->keep(a.text(0), a.is_nothing(1) ? std::nullopt : std::optional(a.text(1))); });
        on("notify", [this](const Args& a) { return notify(a.text(0)); });
        on("close", [this](const Args& a) { forget(a.text(0)), around_->close(a.text(0)); });
        on("showing", [this](const Args&) { return say(Json(from_.showing)); });
        on("tray", [this](const Args& a) { around_->tray(a.text(0)); });
        on("log", [this](const Args& a) { around_->log(utf8::plain(a.text(0), 300)); });
        on("broken", [this](const Args& a) { around_->broken(a.text(0)); });
        on("even", [this](const Args&) { return std::chrono::duration<double, std::milli>(Clock::now() - began_).count(); });
#ifdef _WIN32
        on("offset", [](const Args& a) { return minutes_west(a.number(0)); });
#endif
    }

    const Clock::time_point began_ = Clock::now();
    Clock::time_point turn_ = began_;
    From from_;
    std::shared_ptr<Around> around_;
    std::shared_ptr<Inbox> inbox_;
    /// Answers nobody waits for any more.
    std::set<int> dropped_;
    Engine engine_;
};
}

Watcher::Watcher(From from, std::shared_ptr<Around> around) : inbox_(std::make_shared<Inbox>()) {
    thread_ = std::thread([from = std::move(from), around = std::move(around), inbox = inbox_]() mutable {
        try {
            Run(std::move(from), around, inbox).go();
        } catch (const std::exception& e) {
            if (!inbox->stopped) around->broken(e.what());
        }
    });
}
Watcher::~Watcher() {
    inbox_->stop();
    thread_.join();
}
void Watcher::gone(const std::string& tag) { inbox_->put(Gone{tag}); }
std::chrono::milliseconds Watcher::silent() const { return std::chrono::duration_cast<std::chrono::milliseconds>(Clock::now() - inbox_->alive.load()); }
}
