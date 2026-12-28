#include "outside.h"
#include "app.h"
#include "dialog.h"
#include "win.h"
#include <algorithm>
#include <format>

namespace storm {
namespace {
/// Without 3D: the app may draw with software where there's no graphics card, which isn't meant for other people's pages.
constexpr const char* SWITCHES = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --autoplay-policy=document-user-activation-required --disable-3d-apis --webrtc-ip-handling-policy=default_public_interface_only";

std::optional<places::Rect> first_place(const std::optional<places::Rect>& beside) {
    const auto all = monitors();
    if (all.empty()) return {};
    return places::reading(all[beside ? places::monitor_of(*beside, all) : 0], 860);
}
}

Outside::Outside(address::OutsideRequest asked, const std::optional<places::Rect>& beside, const Log& log, Loop::To to)
    : asked_(std::move(asked)), log_(log), to_(std::move(to)),
      window_({first_place(beside), {360, 320}, pages::back_color(asked_.bar)}, {
                                                                                    .close = [to = to_, id = id] { to([id](App& a) { a.close(id); }); },
                                                                                    .moved = [] {},
                                                                                    .shown_again = [] {},
                                                                                    .sized = [this](SIZE s) { fit(s); },
                                                                                    .focus = [this] { if (page_) (page_shown_ ? page_ : bar_)->focus(); },
                                                                                    .placed = [this] { if (page_) page_->placed(); },
                                                                                }) {
    window_.show();
    open_bar();
    show();
}
Outside::~Outside() { page_.reset(), bar_.reset(); }

/// For what a view tells: `f` gets it with this window, if that's still there by then.
template <class F> auto Outside::send(F f) const {
    return [to = to_, id = id, f](auto... x) { to([id, f, x...](App& a) { if (auto* o = a.outside(id)) f(*o, x...); }); };
}

void Outside::open_bar() {
    View::Look look;
    look.folder = win::local_dir() / L"StormCentral" / L"Outside";
    look.switches = SWITCHES;
    look.back = pages::back_color(asked_.bar);
    look.secret = true;
    look.zooms = look.tools = false;
    View::Heard h;
    h.ready = send([](Outside& o, HRESULT is) {
        if (FAILED(is)) return o.failed(std::format("{:#x}", static_cast<unsigned long>(is)));
        o.bar_->show_page(pages::bar(o.asked_));
        o.open_page();
    });
    h.may_go = [to = to_, id = id](const std::string& url) {
        if (!url.starts_with(pages::ACTION)) return is_own_page(url);
        to([id, what = url.substr(pages::ACTION.size())](App& a) {
            auto* o = a.outside(id);
            if (o && o->pressed(what)) a.close(id);
        });
        return false;
    };
    h.loaded = send([](Outside& o, const std::string&) { o.show(); });
    h.failed = [](const std::string&, const std::string&) {};
    h.gone = send([](Outside& o, bool, const std::string& why) { o.failed(why); });
    bar_ = View::open(window_.get(), std::move(look), std::move(h));
    fit(window_.inside());
}

void Outside::open_page() {
    View::Look look;
    look.browser = bar_->browser();
    look.back = {255, 255, 255};
    look.secret = true;
    look.menus = true;
    // Web pages of other people don't get to put a question over the app.
    look.questions = look.tools = false;
    look.may_load = address::outside_may_load;
    View::Heard h;
    h.ready = send([](Outside& o, HRESULT is) { SUCCEEDED(is) ? o.load() : o.failed(std::format("{:#x}", static_cast<unsigned long>(is))); });
    // Also mailto:, app links and the like: they would leave the window.
    h.may_go = [](const std::string& url) { return address::outside_may_load(url) || url == "about:blank"; };
    h.came = send([](Outside& o, const std::string& url) { o.came(url); });
    h.failed = send([](Outside& o, const std::string&, const std::string& why) { o.failed(why); });
    h.gone = send([](Outside& o, bool, const std::string& why) { o.failed(why); });
    h.new_window = [to = to_, id = id](const std::shared_ptr<NewWindow>& w) {
        // A link that wants a new tab opens here. Pop-up windows don't.
        const auto url = w->size ? std::nullopt : address::outside(w->url);
        if (url) to([id, url](App& a) { if (auto* o = a.outside(id)) o->asked_.url = *url, o->load(); });
    };
    // Ctrl+W, as in a browser. The way back (Alt+Left) and reloading are WebView2's own.
    h.key = [to = to_, id = id](UINT key) {
        if (key != 'W' || GetKeyState(VK_CONTROL) >= 0) return false;
        to([id](App& a) { a.close(id); });
        return true;
    };
    page_ = View::open(window_.get(), std::move(look), std::move(h));
    page_->visible(false);
    fit(window_.inside());
}

void Outside::go(address::OutsideRequest asked) {
    const bool new_look = asked.bar != asked_.bar || asked.spanish != asked_.spanish;
    asked_ = std::move(asked);
    if (new_look) bar_->show_page(pages::bar(asked_));
    load();
    window_.to_front();
}

void Outside::load() {
    failed_ = false;
    at_.reset();
    show();
    if (page_) page_->load(asked_.url);
}

void Outside::show() {
    const auto& at = at_ && !failed_ ? *at_ : asked_.url;
    if (const auto p = address::parts(at)) window_.title(p->host + " - Storm Central");
    bar_->run(pages::bar_state(at, page_ && page_->can_go_back(), failed_, asked_.spanish));
}

/// The bar has the whole window while there's no page to show, for what it says in its place.
void Outside::fit(SIZE s) {
    const LONG top = std::min(s.cy, static_cast<LONG>(pages::BAR_HEIGHT * window_.scale()));
    if (bar_) bar_->bounds({0, 0, s.cx, page_shown_ ? top : s.cy});
    if (page_) page_->bounds({0, top, s.cx, s.cy});
}

bool Outside::pressed(std::string_view what) {
    if (what == "back" && page_) page_->back();
    if (what == "again") load();
    if (what == "browser")
        if (const auto url = address::outside(at_.value_or(asked_.url))) open_in_browser(*url);
    return what == "close";
}
void Outside::came(const std::string& url) {
    if (!address::outside(url) || !page_) return;
    at_ = url;
    failed_ = false;
    page_shown_ = true;
    fit(window_.inside());
    page_->visible(true);
    show();
}
void Outside::failed(const std::string& why) {
    log_.say("outside page failed: " + why);
    failed_ = true;
    page_shown_ = false;
    if (page_) page_->visible(false);
    fit(window_.inside());
    show();
}
}
