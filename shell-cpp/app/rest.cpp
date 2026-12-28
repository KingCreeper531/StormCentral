#include "rest.h"
#include "app.h"
#include "http.h"
#include "win.h"
#include <future>

namespace storm {
using namespace std::chrono_literals;

bool Told::keep(const std::string& key, const std::optional<std::string>& value) {
    const std::lock_guard l(lock_);
    kept_[key] = value;
    return write_whole(file_, say(told::to_json(kept_)));
}
void Told::forget() {
    const std::lock_guard l(lock_);
    if (kept_.empty()) return;
    kept_.clear();
    std::error_code e;
    fs::remove(file_, e);
}
std::optional<std::string> Told::script(std::string_view origin) const {
    const std::lock_guard l(lock_);
    return told::script(origin, kept_, win::random_word());
}

namespace {
/// The app, as the watcher sees it. Its threads call this; the app hears of it as of everything else.
class ToApp : public watch::Around {
public:
    ToApp(Loop::To to, const Log& log, std::shared_ptr<Told> told, std::shared_ptr<std::atomic<bool>> over) : to_(std::move(to)), log_(log), told_(std::move(told)), over_(std::move(over)) {}

    std::optional<watch::Answer> ask(const watch::Question& q) override {
        std::string url = q.url;
        const http::Client* asks = &client_;
#ifdef STORM_TESTS
        // A test's own weather service in place of the real one, and its site: both on this computer.
        const http::Client plain("StormCentral/test", false);
        asks = &plain;
        constexpr std::string_view real = "https://api.weather.gov";
        if (const auto w = win::environment(L"STORM_WEATHER"); w && url.starts_with(std::string(real) + "/")) url.replace(0, real.size(), win::narrow(*w));
#endif
        // No answer is longer: the country's whole list is a few megabytes. The checks give up sooner than after 40 seconds;
        // this ends what they gave up on.
        http::Request r{.url = url, .headers = q.headers, .most = 32 << 20, .patience = 40s, .bring = {"date", "age", "cache-control", "content-type", "last-modified"}};
        if (!q.cookie.empty()) r.headers["Cookie"] = q.cookie;
        auto got = asks->get(r);
        if (!got) return {};
        Json headers = Json::array();
        for (const auto& [k, v] : got->headers) headers.push_back(Json::array({k, v}));
        return watch::Answer{got->status, say(headers), std::move(got->body)};
    }
    bool notify(const Json& n) override {
        bridge::Note note{0, text_or(field(n, "title")), text_or(field(n, "body")), text_or(field(n, "tag")), is_true(field(n, "silent")), is_true(field(n, "stays"))};
        const auto said = std::make_shared<std::promise<bool>>();
        auto shown = said->get_future();
        to_([note = std::move(note), said, over = over_](App& a) { said->set_value(!*over && a.watcher_tells(note)); });
        // The app may be waiting for this thread to end meanwhile: then the page tells of it.
        for (int i = 0; i < 200 && !*over_; i++)
            if (shown.wait_for(50ms) == std::future_status::ready) return shown.get();
        return false;
    }
    void close(const std::string& tag) override { send([tag](App& a) { a.watcher_closes(tag); }); }
    void tray(const std::string& words) override {
        if (const auto s = tray::status(parse(words))) send([s](App& a) { a.draw_tray(*s); });
    }
    void keep(const std::string& key, const std::optional<std::string>& value) override {
        if (!told_->keep(key, value)) log("what was told can't be written");
    }
    void log(const std::string& line) override { log_.say("watch: " + line); }
    void ready() override { send([](App& a) { a.watcher_ready(); }); }
    void broken(const std::string& why) override { send([why](App& a) { a.watcher_broken(why); }); }

private:
    /// Nothing that comes when the page is back already.
    template <class F> void send(F f) const {
        to_([f, over = over_](App& a) { if (!*over) f(a); });
    }

    Loop::To to_;
    Log log_;
    std::shared_ptr<Told> told_;
    std::shared_ptr<std::atomic<bool>> over_;
    const http::Client client_{"StormCentral/" STORM_VERSION " (github.com/" STORM_REPO ")"};
};
}

void Rest::start(watch::From from) {
    end();
    for (const auto& [id, s] : showing_) from.showing.push_back({{"tag", s.note.tag}, {"title", s.note.title}, {"body", s.note.body}, {"at", s.at}});
    over_ = std::make_shared<std::atomic<bool>>(false);
    now_ = Now::Soon;
    watcher_ = std::make_unique<watch::Watcher>(std::move(from), std::make_shared<ToApp>(to_, log_, told, over_));
}

void Rest::end() {
    turn_++;
    if (over_) *over_ = true;
    watcher_.reset();
    // The page was there all the time, and has it better.
    if (now_ == Now::Soon) told->forget();
    now_ = Now::No;
}

void Rest::shown(const bridge::Note& n) {
    std::erase_if(showing_, [&](const auto& s) { return n.tag.empty() ? false : s.second.note.tag == n.tag; });
    showing_[n.id] = {n, now_ms()};
}
void Rest::gone(uint64_t id) {
    const auto it = showing_.find(id);
    if (it == showing_.end()) return;
    if (watcher_) watcher_->gone(it->second.note.tag);
    showing_.erase(it);
}
}
