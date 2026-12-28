#include "app.h"
#include "dialog.h"
#include "install.h"
#include "login.h"
#include "resources.h"
#include "utf8.h"
#include "win.h"
#include "words.h"
#include <algorithm>
#include <charconv>
#include <format>
#include <thread>

namespace storm {
using namespace std::chrono_literals;

namespace {
/// A page that has said nothing for so long stands still.
constexpr auto SILENT = 150s;
constexpr auto LOOK = 30s;

/// Edge's little menu on marked words and its viewer for PDFs aren't the app's, and SmartScreen would tell Microsoft which
/// pages are looked at. A window behind others counts as seen: the page has to go on.
std::string switches() {
    std::string s = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection,CalculateNativeWinOcclusion --autoplay-policy=no-user-gesture-required";
#ifdef STORM_PROBE
    if (const auto more = win::environment(L"STORM_BROWSER_ARGS")) s += " " + win::narrow(*more);
#endif
    return s;
}

/// A window that's opened again soon needn't be loaded anew.
std::chrono::milliseconds rest_after() {
#ifdef STORM_PROBE
    if (const auto ms = win::environment(L"STORM_REST_AFTER_MS")) return std::chrono::milliseconds(_wtoi(ms->c_str()));
#endif
    return 60s;
}

Updates::How how_updates() {
#ifdef STORM_TESTS
    return Updates::How::Installs;
#else
    return login::from_store() ? Updates::How::Store : install::is_installed() ? Updates::How::Installs : Updates::How::Not;
#endif
}

std::string with(std::string text, std::string_view name, std::string_view value) {
    if (const auto at = text.find(name); at != text.npos) text.replace(at, name.size(), value);
    return text;
}
}

Folder Folder::here() {
#ifdef STORM_TESTS
    if (const auto d = win::environment(L"STORM_DATA")) {
        const fs::path data = *d;
        return {data, data / L"WebView", data / L"Update", data / L"logs"};
    }
#endif
    const auto data = win::roaming_dir() / L"StormCentral", local = win::local_dir() / L"StormCentral";
    return {data, local / L"WebView", local / L"Update", data / L"logs"};
}

App::App(Loop& loop, address::Home home, Folder at, const Log& log)
    : loop_(loop), home_(std::move(home)), at_(std::move(at)), log_(log),
      notes_(log_, login::from_store(), [to = loop.to()](uint64_t id, const char* what) { to([id, what](App& a) { a.note(id, what); }); }),
      store_(at_.data / L"settings.json"),
      updates_(Updates::of(how_updates(), at_.downloads, log_, [to = loop.to()](const std::string& v) { to([v](App& a) { a.update_ready(v); }); })),
      rest_(at_.web / L"told.json", log_, loop.to()), panes_(home_, at_.data, log_, loop.to()) {}

void App::start(bool hidden) {
    bring_along();
    tray_ = std::make_unique<TrayIcon>(loop_, [to = loop_.to()](const std::string& id) { to([id](App& a) { a.menu(id); }); });
    if (!tray_->is_there()) log_.say("tray unavailable");
    // A window that can't be brought back doesn't start out of sight.
    hidden = hidden && tray_->is_there();
    open_main(hidden);
    if (hidden) rest_soon();
    updates_->start();
    // A clock of its own: Windows' timers wait while a menu is open or a window is dragged.
    std::thread([to = loop_.to()] {
        for (;;) {
            std::this_thread::sleep_for(LOOK);
            to([](App& a) { a.look(); });
        }
    }).detach();
}

void App::end() {
    // One that was put off goes in as the app quits.
    if (const auto file = updates_->ready()) win::start(*file, L"--updated /S");
    panes_.write_places();
    panes_.close_all();
    outside_.reset();
    rest_.end();
    close_main();
    tray_.reset();
    log_.say("quit");
}

// ─── From the Electron app ───

/// Its places, settings and sign-in. Reads them once; tries again at the next start if they couldn't be read. The note of it is
/// beside the new storage, since it says what that one has got: the Store's version and the installed one can see each other's
/// settings, and have a storage each.
void App::bring_along() {
    const auto note = at_.web / L"moved.json";
    Json said = parse(read_file(note).value_or(""));
    if (!said.is_object()) said = Json::object();
    const moving::OldApp old{at_.data};
    if (is_true(field(said, "done"))) {
        moving_.done = true;
        // Nobody goes back after a month.
        if (const auto at = number_of(field(said, "at")); at && *at + 30 * 86'400 < now() && old.is_there()) {
            old.forget(true);
            log_.say("moving: the old app's browser data is gone");
        }
        return;
    }
    if (!old.is_there()) {
        moving_.done = true;
        write_whole(note, storm::say(Json{{"done", true}, {"nothing", true}}));
        return;
    }
    const auto kept = old.storage(home_.origin());
    if (const auto* all = std::get_if<std::vector<moving::Item>>(&kept)) {
        log_.say(std::format("moving: {} entries from the old app", all->size()));
        moving_.script = moving::script(home_.origin(), *all);
    } else if (const auto* lost = std::get_if<moving::Lost>(&kept)) {
        log_.say("moving: the old app's storage can't be read: " + lost->why);
        moving_.lost_places = true;
    } else {
        log_.say("moving: the old app had kept nothing");
    }
    const auto temp = at_.data / L"moving";
    auto cookies = old.cookies(home_.url(), temp);
    if (auto* all = std::get_if<std::vector<moving::Cookie>>(&cookies)) {
        moving_.cookies = std::move(*all);
    } else if (const auto* lost = std::get_if<moving::Lost>(&cookies)) {
        log_.say("moving: the old app's cookies can't be read: " + lost->why);
        moving_.lost_sign_in = true;
    }
    std::error_code e;
    fs::remove_all(temp, e);
    const uint64_t tried = number_of(field(said, "tried")).value_or(0) + 1;
    said["tried"] = tried;
    // Written down before anything can go wrong with it, so a crash can't make it start over for good.
    if (tried >= 3) said["done"] = true, said["at"] = now();
    write_whole(note, storm::say(said));
}

/// The page has it (or there was nothing for it): from now on it's this app's. Says what didn't come along.
void App::came_along(int64_t n, const std::vector<std::string>& lost) {
    if (std::exchange(moving_.done, true)) return;
    log_.say(std::format("moving: {} entries are in the page's storage, {} aren't", n, lost.size()));
    const bool places = moving_.lost_places || std::ranges::any_of(lost, [](const auto& k) { return k == "stormcentral:v1" || k == "stormcentral:alerts:v1"; });
    if (!places) {
        write_whole(at_.web / L"moved.json", storm::say(Json{{"done", true}, {"at", now()}, {"entries", n}}));
        moving::OldApp{at_.data}.forget(false);
    }
    moving_.script.clear();
    if (!places && !moving_.lost_sign_in) return;
    // Said on a window that's there to be seen, also at login: a warning that never comes is worse than a window.
    show_main();
    const auto& w = words();
    tell(over(), places ? w.lost : w.signed_out, places ? w.lost_why : w.signed_out_why);
}

// ─── The main window ───

template <class F> auto App::main_does(WindowId id, F f) const {
    return [to = loop_.to(), id, f](auto... x) { to([id, f, x...](App& a) { if (a.main_ && a.main_->id == id) f(a, x...); }); };
}

View::Heard App::hear_main(WindowId id) {
    View::Heard h;
    h.ready = main_does(id, [](App& a, HRESULT is) { a.main_ready(is); });
    h.may_go = panes_.may_go();
    h.loaded = main_does(id, [](App& a, const std::string& url) { a.loaded(url); });
    h.failed = main_does(id, [](App& a, const std::string& url, const std::string& why) { a.failed(url, why); });
    h.gone = main_does(id, [](App& a, bool all, const std::string& why) { a.gone(all, why); });
    h.message = main_does(id, [](App& a, const std::string& from, const std::string& text) { a.heard(from, text); });
    h.new_window = main_does(id, [](App& a, const std::shared_ptr<NewWindow>& w) { a.new_window(w); });
    h.saved = main_does(id, [](App& a, const fs::path& file) { a.notes_.own(words().saved, to_utf8(file.filename())); });
    h.title = main_does(id, [](App& a, const std::string& t) { a.title(a.main_->id, t); });
    h.full_screen = main_does(id, [](App& a, bool on) { a.main_->window.full_screen(on); });
    h.zoom = main_does(id, [](App& a, double z) { write_whole(a.at_.data / L"zoom", std::format("{}", z)); });
    h.key = [to = main_does(id, [](App& a, UINT key) { full_screen_key(a.main_->view, key); })](UINT key) {
        if (key == VK_F11) to(key);
        return key == VK_F11;
    };
    return h;
}

void App::open_main(bool hidden) {
    const Place place(at_.data / L"window-state.json");
    const auto saved = place.read();
    const auto screens = monitors();
    const auto at = saved ? std::optional(saved->rect) : screens.empty() ? std::nullopt : std::optional(places::first(screens.front()));
    main_ = std::make_unique<Main>(loop_.to(), Window::Look{at, {360, 560}, pages::FRAME}, at_.data / L"window-state.json");
    main_->maximized = saved && saved->maximized;
    main_->word = win::random_word();
    main_at_ = main_->window.rect();

    View::Look look;
    look.folder = at_.web;
    look.switches = switches();
    look.back = pages::FRAME;
    look.home = home_;
    // What's put into the page's storage comes before the bridge, which tells how it went.
    look.scripts.push_back(IPC);
    if (!moving_.script.empty()) look.scripts.push_back(moving_.script);
    if (auto s = rest_.told->script(home_.origin())) look.scripts.push_back(std::move(*s));
#ifdef STORM_TESTS
    constexpr bool tests = true;
#else
    constexpr bool tests = false;
#endif
    look.scripts.push_back(bridge::script(main_->word, home_.origin(), tests));
    if (!hidden) {
        main_->window.show(main_->maximized);
        main_->window.to_front();
    }
    main_->view = View::open(main_->window.get(), std::move(look), hear_main(main_->id));
}

void App::main_ready(HRESULT is) {
    if (FAILED(is)) {
        const auto why = std::format("WebView2: {:#x}", static_cast<unsigned long>(is));
        log_.say("the window couldn't be opened: " + why);
        tell(nullptr, "Storm Central", why);
        return loop_.end();
    }
    const auto host = address::parts(home_.url()).value_or(address::Parts{}).host;
    for (const auto& c : std::exchange(moving_.cookies, {}))
        if (!main_->view->set_cookie(host, c)) moving_.lost_sign_in = true;
    const auto text = read_file(at_.data / L"zoom").value_or("");
    double z = 0;
    if (std::from_chars(text.data(), text.data() + text.size(), z).ec == std::errc() && z > 0) main_->view->zoom(std::clamp(z, 0.25, 5.0));
    main_->view->show_page(pages::splash(is_spanish()));
}

void App::show_main() {
    rest_.end();
    if (!main_) return open_main(false);
    main_->view->rest(false);
    main_->window.show(main_->maximized);
    main_->window.to_front();
    say(std::string(told::STAYS));
    tell_seen(true);
    panes_.show_panels(true);
}

void App::hide_main() {
    if (!main_) return;
    main_->place.write(main_->window);
    main_->window.hide();
    main_->view->rest(true);
    tell_seen(false);
    panes_.show_panels(false);
    rest_soon();
}

void App::close_main() {
    if (!main_) return;
    main_->place.write(main_->window);
    panes_.close_panels();
    outside_.reset();
    main_.reset();
}

void App::load(const std::string& url) {
    if (main_) main_->view->load(url);
}
void App::say(const std::string& script) {
    if (main_) main_->view->run(script);
}

void App::tell_seen(bool is) {
    if (main_ && main_->stage == Stage::App) say(told::seen(is));
}

void App::loaded(const std::string& url) {
    // Whatever it shows: this version works here.
    install::is_good();
    if (home_.has(url)) {
        // Its backup is the website: no bridge there, so nothing to hear from it either (look).
        const bool ours = home_.is_main(url);
        const Stage stage = ours ? Stage::App : Stage::Backup;
        if (main_->stage != stage) {
            log_.say("the app is loaded");
            main_->heard = Clock::now();
            main_->stage = stage;
        }
        if (!ours) return;
        // The page has what was told.
        if (rest_.now() == Rest::Now::No) rest_.told->forget();
        tell_seen(main_->window.is_visible() && !main_->window.is_minimized());
        // Nothing for the page to take over, but something to say.
        if (!moving_.done && moving_.script.empty()) came_along(0, {});
    } else if (main_->stage == Stage::Splash) {
        const auto at = std::exchange(rest_.at, {});
        load(at.empty() ? home_.url() : at);
    }
}

void App::failed(const std::string& url, const std::string& why) {
    if (!home_.has(url)) return;
    install::is_good();
    log_.say("load failed: " + why);
    main_->stage = Stage::Offline;
    main_->view->show_page(pages::offline(url, why, is_spanish()));
}

/// The page's process ended, or the whole browser behind it: it comes back, since it's what watches for warnings. Not over and
/// over at once.
void App::gone(bool all, const std::string& why) {
    log_.say("the web view ended: " + why);
    const auto now = Clock::now();
    std::erase_if(gone_, [&](auto t) { return now - t >= 60s; });
    gone_.push_back(now);
    if (gone_.size() > 5 && !all) {
        main_->stage = Stage::Offline;
        return main_->view->show_page(pages::offline(home_.url(), why, is_spanish()));
    }
    if (!all && main_->view->reload()) return;
    if (gone_.size() > 5) {
        // There's nothing left that could show a page.
        tell(over(), "Storm Central", why);
        return loop_.end();
    }
    const bool hidden = !main_->window.is_visible();
    close_main();
    open_main(hidden);
}

bool App::keeps_running() const { return tray_ && tray_->is_there() && store_.get().close_to_tray; }

/// It says so itself (bridge.js); when it hasn't for two and a half minutes while this loop kept its time, its clocks stand
/// still and it would warn nobody.
void App::look() {
    const auto now = Clock::now();
    // The computer slept: whoever watches gets its time again.
    const bool late = now - std::exchange(looked_, now) > LOOK * 2;
    panes_.write_places();
    if (const auto s = rest_.silent(); s && *s > SILENT && !late) watcher_broken(std::format("it has said nothing for {} s", s->count() / 1000));
    if (!main_) return;
    main_->place.write(main_->window);
    if (main_->stage != Stage::App || late) {
        main_->heard = now;
    } else if (now - main_->heard > SILENT) {
        log_.say("the page stands still: loading it again");
        main_->heard = now;
        if (!main_->view->reload()) gone(true, "no answer");
    }
}

// ─── Windows ───

void App::close(WindowId id) {
    if (outside(id)) return outside_.reset();
    if (!main_ || main_->id != id) return ask_pane(id);
    if (!keeps_running()) return quit();
    hide_main();
    hint_once();
}

/// A page on air wants to stay (src/components/broadcast/leave-guard.ts); a system's web view asks nobody when its window is
/// closed from outside, so the page is asked here. One that doesn't answer goes.
void App::ask_pane(WindowId id) {
    const auto* p = panes_.find(id);
    if (!p || !p->picture) return panes_.close(id);
    p->view->run(R"((()=>{const e=new Event("beforeunload",{cancelable:true});dispatchEvent(e);return e.defaultPrevented})())", [to = loop_.to(), id](const std::string& stays) {
        to([id, stays](App& a) {
            const auto& w = words();
            if (stays != "true" || ask(nullptr, w.air, w.air_picture, w.close_picture, w.stay)) a.panes_.close(id);
        });
    });
}

void App::moved(WindowId id) {
    if (main_ && main_->id == id) {
        if (const bool small = main_->window.is_minimized(); main_->window.is_visible()) {
            main_->view->rest(small);
            if (std::exchange(main_->minimized, small) != small) tell_seen(!small);
        }
        main_->place.note(main_->window);
        main_at_ = main_->window.rect();
    } else if (auto* p = panes_.find(id)) {
        p->place.note(p->window);
    }
}

/// The page's own name for its window: a streaming program finds the picture by it.
void App::title(WindowId id, const std::string& t) {
    std::string name = utf8::plain(t, 120);
    std::ranges::replace(name, '\n', ' ');
    if (utf8::trim(name).empty()) name = "Storm Central";
    if (main_ && main_->id == id) main_->window.title(name);
    else if (auto* p = panes_.find(id)) p->window.title(name);
}
void App::to_front(WindowId id) {
    if (auto* p = panes_.find(id)) p->window.to_front();
}
void App::new_window(const std::shared_ptr<NewWindow>& w) { panes_.asked(w, main_at_); }

void App::again(const StartWords& args) {
    // The installer of a new version, or of none.
    if (win::has(args, "--quit")) loop_.end();
    else if (!win::has(args, "--hidden")) show_main();
}

// ─── What the page asks for ───

void App::heard(const std::string& from, const std::string& text) {
    const auto asked = bridge::hear(text, from, main_->word, home_);
    if (!asked && !asked.error().id) return log_.say("bridge: ignored a message that isn't from the app's page");
    if (!asked) {
        log_.say(std::format("bridge: {}", asked.error().why));
        return say(bridge::refusal(*asked.error().id, asked.error().why));
    }
    main_->heard = Clock::now();
    answer(asked->id, asked->ask);
}

namespace {
template <class... F> struct Each : F... { using F::operator()...; };
}

void App::answer(uint64_t id, const bridge::Ask& asked) {
    namespace ask = bridge::ask;
    const auto reply = [&](const Json& v) { say(bridge::answer(id, v)); };
    std::visit(Each{
                   [](const ask::Alive&) {},
                   [&](const tray::Status& s) { draw_tray(s); },
                   [&](const ask::ShowWindow&) { show_main(); },
                   [&](const ask::GetSettings&) { reply(settings()); },
                   [&](const settings::Patch& p) { set(p), reply(settings()); },
                   [&](const ask::CheckUpdates&) {
                       std::thread([u = updates_, to = loop_.to(), id] { to([id, s = u->status()](App& a) { a.say(bridge::answer(id, s)); }); }).detach();
                   },
                   [&](const ask::InstallUpdate&) { reply(install()); },
                   [&](const ask::OpenOutside& o) {
                       reply(o.what.has_value());
                       if (!o.what) return;
                       if (outside_) outside_->go(*o.what);
                       else outside_ = std::make_unique<Outside>(*o.what, main_at_, log_, loop_.to());
                   },
                   [&](const bridge::Note& n) { if (notes_.show(n)) rest_.shown(n); },
                   [&](const ask::CloseNote& n) { notes_.close(n.id); },
                   [&](const ask::Moved& m) { came_along(m.n, m.lost); },
               },
               asked);
}

void App::note(uint64_t id, const char* what) {
    const std::string_view is = what;
    // The page brings its window forward itself (notify-web.ts); one that was loaded again since then doesn't know it.
    if (is == "click") show_main();
    if (is != "show") rest_.gone(id);
    say(bridge::told(id, is));
}

// ─── The page put away ───

/// The window went out of sight.
void App::rest_soon() {
    const auto turn = rest_.next_turn();
    if (rest_.failed || rest_.now() != Rest::Now::No) return;
    std::thread([to = loop_.to(), turn] {
        std::this_thread::sleep_for(rest_after());
        to([turn](App& a) {
            if (!a.rest_.is_turn(turn)) return;
            if (a.may_rest()) a.read_page();
            else if (a.main_ && !a.main_->window.is_visible()) a.rest_soon();
        });
    }).detach();
}

bool App::may_rest() const {
    return store_.get().put_away && !rest_.failed && panes_.all().empty() && !outside_ && keeps_running() && main_ && !main_->window.is_visible() && main_->stage == Stage::App && !main_->view->is_audible();
}

/// The part of its storage that is about warnings, and the sign-in for the app's own server: the watcher starts with them.
void App::read_page() {
    main_->view->run(std::string(told::READ), main_does(main_->id, [](App& a, const std::string& said) {
        const auto saved = told::read(said);
        if (!saved) return a.say(std::string(told::STAYS)), a.rest_soon();
        a.main_->view->cookies(a.home_.url(), a.main_does(a.main_->id, [saved](App& app, const std::vector<ComPtr<ICoreWebView2Cookie>>& cookies) {
            if (!app.may_rest() || app.rest_.now() != Rest::Now::No) return app.say(std::string(told::STAYS));
            std::string all;
            for (const auto& c : cookies) all += (all.empty() ? "" : "; ") + win::text_from([&](wchar_t** v) { return c->get_Name(v); }) + "=" + win::text_from([&](wchar_t** v) { return c->get_Value(v); });
            app.rest_.start({std::string(win::resource(RES_WATCH)), app.home_.origin(), *saved, std::move(all), {}});
        }));
    }));
}

void App::watcher_ready() {
    // Somebody opened it meanwhile, or a pop-out did.
    if (!may_rest()) return rest_.end(), say(std::string(told::STAYS));
    const auto at = main_->view->url();
    rest_.at = home_.is_main(at) ? at : "";
    rest_.away();
    close_main();
    log_.say("rest: the page is put away");
}

void App::watcher_broken(const std::string& why) {
    const bool away = rest_.now() == Rest::Now::Yes;
    log_.say((away ? "rest: the page has to watch itself: " : "rest: the page stays: ") + why);
    rest_.end();
    if (!away) return say(std::string(told::STAYS));
    rest_.failed = true;
    open_main(true);
}

bool App::watcher_tells(bridge::Note n) {
    n.id = rest_.next_note();
    const bool shown = notes_.show(n);
    log_.say(std::format("watch: tells{}: {}", shown ? "" : " (not shown)", n.title));
    if (shown) rest_.shown(n);
    return shown;
}
void App::watcher_closes(const std::string& tag) {
    std::vector<uint64_t> ids;
    for (const auto& [id, s] : rest_.showing())
        if (s.note.tag == tag) ids.push_back(id);
    for (const auto id : ids) notes_.close(id), rest_.gone(id);
}

// ─── Settings, menus, updates, the end ───

Json App::settings() const {
    // The system knows better: people switch it off in Task Manager.
    const bool can = login::is_supported();
    return {{"closeToTray", store_.get().close_to_tray}, {"launchAtLogin", can && login::is_on()}, {"launchAtLoginSupported", can}, {"closeToTraySupported", tray_ && tray_->is_there()}};
}

void App::set(const settings::Patch& p) {
    auto s = store_.get();
    if (p.close_to_tray) s.close_to_tray = *p.close_to_tray;
    if (p.launch_at_login) {
        if (login::is_supported() && !login::set(*p.launch_at_login)) log_.say("settings: opening at login couldn't be changed");
        s.launch_at_login = *p.launch_at_login;
    }
    log_.say(std::format("settings: closeToTray {}, launchAtLogin {}", s.close_to_tray, s.launch_at_login));
    if (!store_.set(s)) log_.say("settings: couldn't be written");
}

void App::hint_once() {
    auto s = store_.get();
    if (std::exchange(s.tray_hint_shown, true)) return;
    store_.set(s);
    notes_.own(words().hint, words().hint_tray);
}

void App::menu(const std::string& id) {
    const auto& w = words();
    if (id == "open") show_main();
    else if (id == "quit") quit();
    else if (id == "check") std::thread([u = updates_, to = loop_.to()] { to([s = u->status()](App& a) { a.checked(s); }); }).detach();
    else if (id == "notes") open_in_browser("https://github.com/" STORM_REPO "/releases");
    else if (id == "logs") open_folder(at_.logs);
    else if (id == "licenses") {
        const auto file = at_.data / L"licenses.txt";
        if (write_whole(file, win::resource(RES_LICENSES))) open_folder(file);
    } else if (id == "about") {
        tell(over(), "Storm Central " STORM_VERSION, std::format("{}\n\n{}\nWebView2 {}", w.about_why, home_.url(), web_view_version()));
    }
}

void App::checked(const Json& s) {
    const auto& w = words();
    const auto state = text_or(field(s, "state"));
    if (state == "ready") update_ready(text_or(field(s, "latest")));
    else if (state == "downloading") tell(over(), "Storm Central", w.downloading);
    else if (state == "store") tell(over(), "Storm Central", w.store);
    else if (state == "error") tell(over(), w.no_check, w.no_check_why);
    else tell(over(), w.up_to_date, STORM_VERSION);
}

void App::update_ready(const std::string& version) {
    const auto& w = words();
    if (ask(over(), with(w.ready, "{v}", version), w.ready_why, w.restart, w.later)) install();
}

/// Restarts into the downloaded version.
bool App::install() {
    const auto file = updates_->ready();
    if (!file || stays_on_air()) return false;
    // As electron-updater starts it.
    if (!win::start(*file, L"--updated /S --force-run")) return log_.say("updates: the installer didn't start"), false;
    log_.say("updates: installing");
    updates_->started();
    loop_.end();
    return true;
}

bool App::stays_on_air() {
    const auto& w = words();
    return panes_.on_air() && !ask(over(), w.air, w.air_all, w.end_air, w.stay);
}
void App::quit() {
    if (!stays_on_air()) loop_.end();
}
}
