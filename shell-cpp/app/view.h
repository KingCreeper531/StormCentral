// A web view (WebView2, the engine Edge has) in a window. Making one takes a moment and nothing waits for it: until it's
// there, what's asked of it does nothing.
#pragma once
#include "address.h"
#include "files.h"
#include "moving.h"
#include "pages.h"
#include <functional>
#include <memory>
#include <wrl/client.h>

// WebView2's needs what that one says.
#include <objbase.h>
#include <WebView2.h>

namespace storm {
using Microsoft::WRL::ComPtr;

/// WebView2's version on this PC, or nothing: it isn't there.
std::string web_view_version();

/// A page wants a window of its own (window.open). It waits until this is gone, and gets none unless `give` was called.
class NewWindow {
public:
    explicit NewWindow(ICoreWebView2NewWindowRequestedEventArgs* args, ComPtr<ICoreWebView2Environment> browser);
    ~NewWindow();
    NewWindow(const NewWindow&) = delete;
    NewWindow& operator=(const NewWindow&) = delete;

    std::string url;
    /// As large as it's asked for, in points; none for a plain link.
    std::optional<SIZE> size;
    /// The same browser: that's what lets the two pages talk to each other.
    ComPtr<ICoreWebView2Environment> browser;
    void give(ICoreWebView2* view);

private:
    ComPtr<ICoreWebView2NewWindowRequestedEventArgs> args_;
    ComPtr<ICoreWebView2Deferral> wait_;
};

class View : public std::enable_shared_from_this<View> {
public:
    struct Look {
        /// Where its browser keeps its things, and what it's started with; or the browser of a view that's there.
        fs::path folder;
        std::string switches;
        ComPtr<ICoreWebView2Environment> browser;
        pages::Color back;
        /// Keeps nothing.
        bool secret = false;
        bool zooms = true, tools = true, menus = false;
        /// Run before a page's own code, in this order.
        std::vector<std::string> scripts;
        /// Whose pages may ask for the place and the like. Others get no permission at all.
        std::optional<address::Home> home;
        /// A page's own questions (alert, confirm).
        bool questions = true;
        /// Asked about every single thing a page loads; none: all of it.
        std::function<bool(const std::string& url)> may_load;
    };
    /// What it tells. Called by WebView2 in the middle of something: all but `may_go` and `key` only pass it on. Those that
    /// are missing aren't asked for.
    struct Heard {
        /// It's there: S_OK, or why it isn't.
        std::function<void(HRESULT)> ready;
        std::function<bool(const std::string& url)> may_go;
        /// Something of the page is on the way.
        std::function<void(const std::string& url)> came;
        std::function<void(const std::string& url)> loaded;
        std::function<void(const std::string& url, const std::string& why)> failed;
        /// Its process ended; `all`: the whole browser, so that the view is no use any more.
        std::function<void(bool all, const std::string& why)> gone;
        std::function<void(const std::string& from, const std::string& text)> message;
        std::function<void(std::shared_ptr<NewWindow>)> new_window;
        /// None: a page may save nothing.
        std::function<void(const fs::path& file)> saved;
        std::function<void(const std::string& title)> title;
        std::function<void(bool on)> full_screen;
        std::function<void(double)> zoom;
        /// The page closes itself.
        std::function<void()> closed;
        /// A key goes down. True: it's done, the page doesn't get it.
        std::function<bool(UINT key)> key;
    };
    static std::shared_ptr<View> open(HWND in, Look look, Heard heard);
    ~View();
    View(const View&) = delete;
    View& operator=(const View&) = delete;

    void load(const std::string& url);
    void show_page(const std::string& html);
    bool reload();
    void back();
    bool can_go_back() const;
    std::string url() const;
    /// `then` gets the answer as JSON, or nothing.
    void run(const std::string& script, std::function<void(std::string)> then = {});
    void bounds(const RECT& r);
    void visible(bool on);
    void focus();
    void placed();
    void zoom(double z);
    void tools();
    /// Nobody sees it: WebView2 gives back what it can, and the page goes on.
    void rest(bool on);
    /// Somebody listens to it: the weather radio, a warning read out.
    bool is_audible() const;
    bool set_cookie(const std::string& host, const moving::Cookie& c);
    void cookies(const std::string& url, std::function<void(std::vector<ComPtr<ICoreWebView2Cookie>>)> then);

    ICoreWebView2* get() const { return web_.Get(); }
    ComPtr<ICoreWebView2Environment> browser() const { return look_.browser; }

private:
    View(HWND in, Look look, Heard heard) : in_(in), look_(std::move(look)), heard_(std::make_shared<Heard>(std::move(heard))) {}
    HRESULT start_browser();
    HRESULT start_view();
    HRESULT dress();
    HRESULT listen();
    /// One script after the other, then `ready`.
    void add_script(size_t which);
    void done(HRESULT is);
    template <class T> ComPtr<T> as() const {
        ComPtr<T> t;
        if (web_) web_.As(&t);
        return t;
    }

    HWND in_;
    Look look_;
    /// The view's handlers hold it too: WebView2 may still call one while the view goes.
    std::shared_ptr<const Heard> heard_;
    ComPtr<ICoreWebView2Controller> controller_;
    ComPtr<ICoreWebView2> web_;
    std::optional<RECT> bounds_;
    bool visible_ = true;
};
}
