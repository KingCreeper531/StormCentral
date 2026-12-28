// Only in a build for tests: lets a test look into the app's page and press its window's buttons, over a socket of this
// computer (STORM_TEST_PORT). A line of JSON in, one out.
#include <winsock2.h>
#include <ws2tcpip.h>

#include "app.h"
#include "win.h"
#include <algorithm>
#include <future>
#include <thread>

namespace storm {
namespace {
void serve(SOCKET s, const Loop::To& to) {
    std::string have;
    char some[4096];
    for (int n; (n = recv(s, some, sizeof some, 0)) > 0;) {
        have.append(some, static_cast<size_t>(n));
        for (size_t end; (end = have.find('\n')) != have.npos; have.erase(0, end + 1)) {
            const auto said = std::make_shared<std::promise<std::string>>();
            auto answer = said->get_future();
            const auto once = std::make_shared<std::atomic<bool>>(false);
            to([what = parse(have.substr(0, end)), said, once](App& a) { a.test(what, [said, once](const std::string& v) { if (!once->exchange(true)) said->set_value(v); }); });
            const auto line = (answer.wait_for(std::chrono::seconds(20)) == std::future_status::ready ? answer.get() : "\"no answer\"") + "\n";
            if (send(s, line.data(), static_cast<int>(line.size()), 0) < 0) return;
        }
    }
}
Json place(const Window& w) {
    const auto r = w.rect();
    return Json::array({r.x, r.y, r.width, r.height});
}
}

void listen_for_tests(const Loop::To& to) {
    const auto port = win::environment(L"STORM_TEST_PORT");
    WSADATA d{};
    if (!port || WSAStartup(MAKEWORD(2, 2), &d) != 0) return;
    const SOCKET l = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    sockaddr_in at{};
    at.sin_family = AF_INET;
    at.sin_port = htons(static_cast<u_short>(_wtoi(port->c_str())));
    at.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    if (bind(l, reinterpret_cast<const sockaddr*>(&at), sizeof at) != 0 || listen(l, SOMAXCONN) != 0) return;
    std::thread([l, to] {
        for (SOCKET s; (s = accept(l, nullptr, nullptr)) != INVALID_SOCKET;) std::thread([s, to] { serve(s, to), closesocket(s); }).detach();
    }).detach();
}

void App::test(const Json& what, std::function<void(std::string)> say) {
    const auto done = [&] { say("true"); };
    const auto text = [](const Json& v) { return storm::say(v); };
    const auto which = number_of(field(what, "in"));
    const Pane* pane = which && *which < panes_.all().size() ? panes_.all()[*which].get() : nullptr;
    View* view = which ? pane ? pane->view.get() : nullptr : main_ ? main_->view.get() : nullptr;
    const auto act = text_or(field(what, "do"));
    if (act == "eval") {
        // The answer has to be a text: say JSON.stringify(...).
        if (view) view->run(text_or(field(what, "code")), [say](const std::string& r) { say(r.empty() ? "\"\"" : r); });
    } else if (act == "windows") {
        Json panes = Json::array();
        for (const auto& p : panes_.all()) panes.push_back({{"picture", p->picture}, {"title", p->window.title()}, {"visible", p->window.is_visible()}, {"at", place(p->window)}, {"maximized", p->window.is_maximized()}});
        const Json main = main_ ? Json{{"visible", main_->window.is_visible()}, {"at", place(main_->window)}, {"maximized", main_->window.is_maximized()}} : Json();
        say(text({{"main", main}, {"panes", panes}, {"outside", outside_ ? Json(outside_->window().title()) : Json()}, {"trayShown", tray_ && tray_->is_there()}}));
    } else if (act == "close") {
        if (which ? pane != nullptr : main_ != nullptr) close(which ? pane->id : main_->id);
        done();
    } else if (act == "menu") {
        menu(text_or(field(what, "id")));
        done();
    } else if (act == "cookies") {
        if (view) view->cookies(text_or(field(what, "url")), [say, text](const std::vector<ComPtr<ICoreWebView2Cookie>>& all) {
            Json out = Json::array();
            for (const auto& c : all) {
                BOOL secure = FALSE, hidden = FALSE;
                c->get_IsSecure(&secure), c->get_IsHttpOnly(&hidden);
                const auto word = [&](auto get) { return win::text_from([&](wchar_t** v) { return (c.Get()->*get)(v); }); };
                out.push_back({{"name", word(&ICoreWebView2Cookie::get_Name)}, {"value", word(&ICoreWebView2Cookie::get_Value)}, {"path", word(&ICoreWebView2Cookie::get_Path)}, {"domain", word(&ICoreWebView2Cookie::get_Domain)}, {"secure", secure != FALSE}, {"httpOnly", hidden != FALSE}});
            }
            say(text(out));
        });
    } else if (act == "note") {
        // Presses the newest notification.
        const auto& all = rest_.showing();
        const auto newest = std::ranges::max_element(all, {}, [](const auto& s) { return s.second.at; });
        if (newest != all.end()) loop_.to()([id = newest->first](App& a) { a.note(id, "click"); });
        done();
    } else if (act == "break") {
        watcher_broken("a test");
        done();
    } else if (act == "look") {
        look();
        done();
    } else {
        say("\"unknown\"");
    }
}
}
