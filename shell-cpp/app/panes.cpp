#include "panes.h"
#include "app.h"
#include "bridge.h"
#include "dialog.h"
#include "win.h"
#include <algorithm>
#include <format>

namespace storm {
WindowId next_window_id() {
    static WindowId last = 0;
    return ++last;
}

Frame::Frame(const Loop::To& to, const Window::Look& look, fs::path place_file)
    : place(std::move(place_file)),
      window(look, {
                       .close = [to, id = id] { to([id](App& a) { a.close(id); }); },
                       .moved = [to, id = id] { to([id](App& a) { a.moved(id); }); },
                       .shown_again = [] {},
                       .sized = [this](SIZE s) { if (view) view->bounds({0, 0, s.cx, s.cy}); },
                       .focus = [this] { if (view) view->focus(); },
                       .placed = [this] { if (view) view->placed(); },
                   }) {}

bool full_screen_key(const std::shared_ptr<View>& view, UINT key) {
    if (key != VK_F11 || !view) return false;
    view->run("document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()");
    return true;
}
bool is_own_page(std::string_view url) { return url.starts_with("data:text/html") || url == "about:blank" || url.empty(); }

std::function<bool(const std::string&)> Panes::may_go() const {
    return [home = home_, to = to_](const std::string& url) {
        if (home.has(url) || is_own_page(url)) return true;
        to([url](App&) { open_in_browser(url); });
        return false;
    };
}

void Panes::asked(const std::shared_ptr<NewWindow>& w, const std::optional<places::Rect>& main) {
    if (const auto key = address::popout_key(home_, w->url)) return open(*key, w, main);
    if (home_.has(w->url)) to_([url = w->url](App& a) { a.load(url); });
    else open_in_browser(w->url);
}

void Panes::open(const std::string& key, const std::shared_ptr<NewWindow>& w, const std::optional<places::Rect>& main) {
    const bool picture = key == "picture", tall = w->size && w->size->cy > w->size->cx;
    const auto file = data_ / std::format("popout-{}.json", !picture ? key : tall ? "picture-tall" : "picture-wide");
    const auto screens = monitors();
    const size_t home = main ? places::monitor_of(*main, screens) : 0;
    auto at = Place(file).read();
    if (picture) at = places::picture_again(at, tall);
    if (!at && picture) {
        if (const auto r = places::picture(tall, home, screens)) at = places::Saved{*r, false};
    } else if (!at) {
        at = places::popout(home, screens);
    }

    auto p = std::make_unique<Pane>(to_, Window::Look{at ? std::optional(at->rect) : std::nullopt, {320, 240}, pages::PAGE}, file, picture);
    const auto id = p->id;
    const auto word = win::random_word();
    View::Heard h;
    // The page comes into it once it's dressed.
    h.ready = [to = to_, id, w, log = log_, key](HRESULT is) {
        to([id, w, log, key, is](App& a) {
            auto* p = a.panes().find(id);
            if (p && SUCCEEDED(is)) return w->give(p->view->get()), log.say("pop-out opened: " + key);
            log.say(std::format("pop-out {} couldn't be opened: {:#x}", key, static_cast<unsigned long>(is)));
            a.panes().close(id);
        });
    };
    h.may_go = may_go();
    h.failed = [](const std::string&, const std::string&) {};
    h.gone = [to = to_, id](bool, const std::string&) { to([id](App& a) { if (auto* p = a.panes().find(id)) p->view->reload(); }); };
    h.message = [to = to_, id, word, home = home_](const std::string& from, const std::string& text) {
        const auto ask = bridge::hear_pane(text, from, word, home);
        if (ask) to([id, ask](App& a) { *ask == bridge::PaneAsk::Close ? a.panes().close(id) : a.to_front(id); });
    };
    h.new_window = [to = to_](std::shared_ptr<NewWindow> n) { to([n](App& a) { a.new_window(n); }); };
    h.title = [to = to_, id](const std::string& t) { to([id, t](App& a) { a.title(id, t); }); };
    h.full_screen = [to = to_, id](bool on) { to([id, on](App& a) { if (auto* p = a.panes().find(id)) p->window.full_screen(on); }); };
    h.closed = [to = to_, id] { to([id](App& a) { a.panes().close(id); }); };
    h.key = [to = to_, id](UINT key) {
        if (key == VK_F11) to([id, key](App& a) { if (auto* p = a.panes().find(id)) full_screen_key(p->view, key); });
        return key == VK_F11;
    };
    View::Look look;
    look.browser = w->browser;
    look.back = pages::PAGE;
    look.scripts = {IPC, bridge::pane_script(word)};
    look.home = home_;
    p->window.show(at && at->maximized);
    p->view = View::open(p->window.get(), std::move(look), std::move(h));
    open_.push_back(std::move(p));
}

Pane* Panes::find(WindowId id) const {
    const auto it = std::ranges::find(open_, id, [](const auto& p) { return p->id; });
    return it == open_.end() ? nullptr : it->get();
}
void Panes::close(WindowId id) {
    const auto it = std::ranges::find(open_, id, [](const auto& p) { return p->id; });
    if (it == open_.end()) return;
    const auto p = std::move(*it);
    open_.erase(it);
    p->place.write(p->window);
}
void Panes::show_panels(bool on) {
    for (const auto& p : open_)
        if (!p->picture) on ? p->window.show() : p->window.hide();
}
void Panes::close_panels() {
    std::vector<WindowId> ids;
    for (const auto& p : open_)
        if (!p->picture) ids.push_back(p->id);
    for (const auto id : ids) close(id);
}
bool Panes::on_air() const { return std::ranges::any_of(open_, &Pane::picture); }
void Panes::write_places() {
    for (const auto& p : open_) p->place.write(p->window);
}
}
