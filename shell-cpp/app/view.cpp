#include "view.h"
#include "win.h"
#include <WebView2EnvironmentOptions.h>
#include <format>
#include <wrl/event.h>

namespace storm {
using Microsoft::WRL::Callback;
using win::text_from, win::wide;

namespace {
constexpr HRESULT NONE = E_POINTER;

/// What a getter of WebView2's says, or `otherwise`.
template <class T, class Get> T asked(Get get, T otherwise = {}) {
    T v = otherwise;
    return SUCCEEDED(get(&v)) ? v : otherwise;
}

/// ERR_NAME_NOT_RESOLVED as people know it, rather than a number.
const char* why(COREWEBVIEW2_WEB_ERROR_STATUS status) {
    switch (status) {
    case COREWEBVIEW2_WEB_ERROR_STATUS_HOST_NAME_NOT_RESOLVED: return "ERR_NAME_NOT_RESOLVED";
    case COREWEBVIEW2_WEB_ERROR_STATUS_DISCONNECTED: return "ERR_INTERNET_DISCONNECTED";
    case COREWEBVIEW2_WEB_ERROR_STATUS_TIMEOUT: return "ERR_TIMED_OUT";
    case COREWEBVIEW2_WEB_ERROR_STATUS_CANNOT_CONNECT:
    case COREWEBVIEW2_WEB_ERROR_STATUS_SERVER_UNREACHABLE: return "ERR_CONNECTION_REFUSED";
    case COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_ABORTED:
    case COREWEBVIEW2_WEB_ERROR_STATUS_CONNECTION_RESET: return "ERR_CONNECTION_RESET";
    case COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_COMMON_NAME_IS_INCORRECT:
    case COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_EXPIRED:
    case COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_REVOKED:
    case COREWEBVIEW2_WEB_ERROR_STATUS_CERTIFICATE_IS_INVALID: return "ERR_CERT";
    default: return "ERR_FAILED";
    }
}

std::wstring browser_language() {
    wchar_t name[LOCALE_NAME_MAX_LENGTH]{};
    return LCIDToLocaleName(GetUserDefaultUILanguage(), name, LOCALE_NAME_MAX_LENGTH, LOCALE_ALLOW_NEUTRAL_NAMES) ? name : L"en-US";
}
}

std::string web_view_version() {
    return text_from([](wchar_t** v) { return GetAvailableCoreWebView2BrowserVersionString(nullptr, v); });
}

NewWindow::NewWindow(ICoreWebView2NewWindowRequestedEventArgs* args, ComPtr<ICoreWebView2Environment> b) : browser(std::move(b)), args_(args) {
    // Else WebView2 opens a window of its own.
    args->put_Handled(TRUE);
    args->GetDeferral(&wait_);
    url = text_from([&](wchar_t** v) { return args->get_Uri(v); });
    ComPtr<ICoreWebView2WindowFeatures> f;
    if (FAILED(args->get_WindowFeatures(&f)) || !f || !asked<BOOL>([&](BOOL* v) { return f->get_HasSize(v); })) return;
    size = SIZE{static_cast<LONG>(asked<UINT32>([&](UINT32* v) { return f->get_Width(v); })), static_cast<LONG>(asked<UINT32>([&](UINT32* v) { return f->get_Height(v); }))};
}
NewWindow::~NewWindow() {
    if (wait_) wait_->Complete();
}
void NewWindow::give(ICoreWebView2* view) { args_->put_NewWindow(view); }

// ─── Making one ───

std::shared_ptr<View> View::open(HWND in, Look look, Heard heard) {
    const std::shared_ptr<View> v(new View(in, std::move(look), std::move(heard)));
    v->done(v->look_.browser ? v->start_view() : v->start_browser());
    return v;
}
View::~View() {
    if (controller_) controller_->Close();
}

/// Only trouble is told on the way; that it's ready, `add_script` does.
void View::done(HRESULT is) {
    if (FAILED(is) && heard_->ready) heard_->ready(is);
}

HRESULT View::start_browser() {
    const auto options = Microsoft::WRL::Make<CoreWebView2EnvironmentOptions>();
    if (!options) return E_OUTOFMEMORY;
    options->put_AdditionalBrowserArguments(wide(look_.switches).c_str());
    options->put_Language(browser_language().c_str());
    return CreateCoreWebView2EnvironmentWithOptions(nullptr, look_.folder.c_str(), options.Get(), Callback<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler>([me = weak_from_this()](HRESULT is, ICoreWebView2Environment* made) {
        const auto v = me.lock();
        if (!v) return S_OK;
        v->look_.browser = made;
        v->done(FAILED(is) ? is : made ? v->start_view() : NONE);
        return S_OK;
    }).Get());
}

HRESULT View::start_view() {
    const auto made = Callback<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler>([me = weak_from_this()](HRESULT is, ICoreWebView2Controller* c) {
        const auto v = me.lock();
        if (!v) {
            // Its window was closed meanwhile.
            if (c) c->Close();
            return S_OK;
        }
        if (SUCCEEDED(is) && !c) is = NONE;
        if (SUCCEEDED(is)) {
            v->controller_ = c;
            is = c->get_CoreWebView2(&v->web_);
        }
        if (SUCCEEDED(is)) is = v->dress();
        if (SUCCEEDED(is)) is = v->listen();
        if (SUCCEEDED(is)) v->add_script(0);
        v->done(is);
        return S_OK;
    });
    ComPtr<ICoreWebView2Environment10> newer;
    ComPtr<ICoreWebView2ControllerOptions> options;
    if (FAILED(look_.browser.As(&newer)) || FAILED(newer->CreateCoreWebView2ControllerOptions(&options))) {
        // A WebView2 of before 2022 can't keep a page's things to itself, and an outside page has to.
        return look_.secret ? E_NOINTERFACE : look_.browser->CreateCoreWebView2Controller(in_, made.Get());
    }
    if (FAILED(options->put_IsInPrivateModeEnabled(look_.secret)) && look_.secret) return E_NOINTERFACE;
    if (ComPtr<ICoreWebView2ControllerOptions3> o; SUCCEEDED(options.As(&o))) o->put_DefaultBackgroundColor({255, look_.back.r, look_.back.g, look_.back.b});
    return newer->CreateCoreWebView2ControllerWithOptions(in_, options.Get(), made.Get());
}

HRESULT View::dress() {
    if (ComPtr<ICoreWebView2Controller2> c; SUCCEEDED(controller_.As(&c))) c->put_DefaultBackgroundColor({255, look_.back.r, look_.back.g, look_.back.b});
    ComPtr<ICoreWebView2Settings> s;
    if (const HRESULT is = web_->get_Settings(&s); FAILED(is)) return is;
    s->put_IsStatusBarEnabled(FALSE);
    s->put_AreDefaultContextMenusEnabled(look_.menus);
    s->put_AreDevToolsEnabled(look_.tools);
    s->put_IsZoomControlEnabled(look_.zooms);
    s->put_AreDefaultScriptDialogsEnabled(look_.questions);
    s->put_IsWebMessageEnabled(heard_->message != nullptr);
    // Edge's own page for that would show for a moment before ours.
    s->put_IsBuiltInErrorPageEnabled(FALSE);
    if (ComPtr<ICoreWebView2Settings5> n; SUCCEEDED(s.As(&n))) n->put_IsPinchZoomEnabled(look_.zooms);
    if (ComPtr<ICoreWebView2Settings6> n; SUCCEEDED(s.As(&n))) n->put_IsSwipeNavigationEnabled(FALSE);
    RECT all{};
    GetClientRect(in_, &all);
    controller_->put_Bounds(bounds_.value_or(all));
    controller_->put_IsVisible(visible_);
    return S_OK;
}

void View::add_script(size_t which) {
    if (which == look_.scripts.size()) {
        look_.scripts.clear();
        // The window had the keyboard before there was a page to give it to.
        if (GetFocus() == in_ && visible_) focus();
        if (heard_->ready) heard_->ready(S_OK);
        return;
    }
    done(web_->AddScriptToExecuteOnDocumentCreated(wide(look_.scripts[which]).c_str(), Callback<ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler>([me = weak_from_this(), which](HRESULT is, LPCWSTR) {
        if (const auto v = me.lock()) SUCCEEDED(is) ? v->add_script(which + 1) : v->done(is);
        return S_OK;
    }).Get()));
}

// ─── What it tells ───

HRESULT View::listen() {
    // The handlers live as long as the view in WebView2 does: they hold what they need, and never the view itself.
    const auto heard = heard_;
    const auto home = look_.home;
    EventRegistrationToken t{};
    HRESULT all = S_OK;
    const auto added = [&](HRESULT is) { if (SUCCEEDED(all)) all = is; };

    // Which page it was that didn't come: Source is still the one before.
    const auto going = std::make_shared<std::string>();
    added(web_->add_NavigationStarting(Callback<ICoreWebView2NavigationStartingEventHandler>([heard, going](ICoreWebView2*, ICoreWebView2NavigationStartingEventArgs* a) {
        *going = text_from([&](wchar_t** v) { return a->get_Uri(v); });
        return a->put_Cancel(heard->may_go && !heard->may_go(*going));
    }).Get(), &t));
    added(web_->add_ContentLoading(Callback<ICoreWebView2ContentLoadingEventHandler>([heard](ICoreWebView2* v, ICoreWebView2ContentLoadingEventArgs*) {
        if (heard->came) heard->came(text_from([&](wchar_t** u) { return v->get_Source(u); }));
        return S_OK;
    }).Get(), &t));
    added(web_->add_NavigationCompleted(Callback<ICoreWebView2NavigationCompletedEventHandler>([heard, home, going](ICoreWebView2* v, ICoreWebView2NavigationCompletedEventArgs* a) {
        const bool ok = asked<BOOL>([&](BOOL* x) { return a->get_IsSuccess(x); });
        const auto status = asked<COREWEBVIEW2_WEB_ERROR_STATUS>([&](auto* x) { return a->get_WebErrorStatus(x); });
        int http = 0;
        if (ComPtr<ICoreWebView2NavigationCompletedEventArgs2> n; SUCCEEDED(a->QueryInterface(IID_PPV_ARGS(&n)))) n->get_HttpStatusCode(&http);
        // Another site's 404 has a page of its own to show. Our server's 502 has too, and nothing on it watches for warnings.
        if (http >= 500 && home && home->has(*going)) heard->failed(*going, std::format("HTTP {}", http));
        else if (ok || http) heard->loaded ? heard->loaded(text_from([&](wchar_t** u) { return v->get_Source(u); })) : void();
        // One replaced by another isn't a failure.
        else if (status != COREWEBVIEW2_WEB_ERROR_STATUS_OPERATION_CANCELED) heard->failed(*going, why(status));
        return S_OK;
    }).Get(), &t));
    added(web_->add_ProcessFailed(Callback<ICoreWebView2ProcessFailedEventHandler>([heard](ICoreWebView2*, ICoreWebView2ProcessFailedEventArgs* a) {
        const auto kind = asked<COREWEBVIEW2_PROCESS_FAILED_KIND>([&](auto* x) { return a->get_ProcessFailedKind(x); }, COREWEBVIEW2_PROCESS_FAILED_KIND_UNKNOWN_PROCESS_EXITED);
        // Frames, the drawing and helpers come back by themselves; a page that hangs is found by its silence (App::look).
        if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED) heard->gone(true, "the browser's process");
        if (kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED) heard->gone(false, "the page's process");
        return S_OK;
    }).Get(), &t));
    // Only what the app uses, and only for its own pages: the place, saving several files, sound.
    added(web_->add_PermissionRequested(Callback<ICoreWebView2PermissionRequestedEventHandler>([home](ICoreWebView2*, ICoreWebView2PermissionRequestedEventArgs* a) {
        const auto kind = asked<COREWEBVIEW2_PERMISSION_KIND>([&](auto* x) { return a->get_PermissionKind(x); });
        const bool ours = home && home->has(text_from([&](wchar_t** u) { return a->get_Uri(u); }));
        const bool may = ours && (kind == COREWEBVIEW2_PERMISSION_KIND_GEOLOCATION || kind == COREWEBVIEW2_PERMISSION_KIND_MULTIPLE_AUTOMATIC_DOWNLOADS || kind == COREWEBVIEW2_PERMISSION_KIND_AUTOPLAY);
        // Asked each time, not remembered: the answer is always the same.
        if (ComPtr<ICoreWebView2PermissionRequestedEventArgs3> n; SUCCEEDED(a->QueryInterface(IID_PPV_ARGS(&n)))) n->put_SavesInProfile(FALSE);
        return a->put_State(may ? COREWEBVIEW2_PERMISSION_STATE_ALLOW : COREWEBVIEW2_PERMISSION_STATE_DENY);
    }).Get(), &t));
    added(web_->add_NewWindowRequested(Callback<ICoreWebView2NewWindowRequestedEventHandler>([heard, browser = look_.browser](ICoreWebView2*, ICoreWebView2NewWindowRequestedEventArgs* a) {
        const auto w = std::make_shared<NewWindow>(a, browser);
        if (heard->new_window) heard->new_window(w);
        return S_OK;
    }).Get(), &t));
    if (heard->message)
        added(web_->add_WebMessageReceived(Callback<ICoreWebView2WebMessageReceivedEventHandler>([heard](ICoreWebView2*, ICoreWebView2WebMessageReceivedEventArgs* a) {
            heard->message(text_from([&](wchar_t** v) { return a->get_Source(v); }), text_from([&](wchar_t** v) { return a->TryGetWebMessageAsString(v); }));
            return S_OK;
        }).Get(), &t));
    if (heard->title)
        added(web_->add_DocumentTitleChanged(Callback<ICoreWebView2DocumentTitleChangedEventHandler>([heard](ICoreWebView2* v, IUnknown*) {
            heard->title(text_from([&](wchar_t** x) { return v->get_DocumentTitle(x); }));
            return S_OK;
        }).Get(), &t));
    if (heard->full_screen)
        added(web_->add_ContainsFullScreenElementChanged(Callback<ICoreWebView2ContainsFullScreenElementChangedEventHandler>([heard](ICoreWebView2* v, IUnknown*) {
            heard->full_screen(asked<BOOL>([&](BOOL* x) { return v->get_ContainsFullScreenElement(x); }));
            return S_OK;
        }).Get(), &t));
    if (heard->closed)
        added(web_->add_WindowCloseRequested(Callback<ICoreWebView2WindowCloseRequestedEventHandler>([heard](ICoreWebView2*, IUnknown*) {
            heard->closed();
            return S_OK;
        }).Get(), &t));
    if (heard->zoom)
        added(controller_->add_ZoomFactorChanged(Callback<ICoreWebView2ZoomFactorChangedEventHandler>([heard](ICoreWebView2Controller* c, IUnknown*) {
            heard->zoom(asked<double>([&](double* x) { return c->get_ZoomFactor(x); }, 1.0));
            return S_OK;
        }).Get(), &t));
    if (heard->key)
        added(controller_->add_AcceleratorKeyPressed(Callback<ICoreWebView2AcceleratorKeyPressedEventHandler>([heard](ICoreWebView2Controller*, ICoreWebView2AcceleratorKeyPressedEventArgs* a) {
            const auto kind = asked<COREWEBVIEW2_KEY_EVENT_KIND>([&](auto* x) { return a->get_KeyEventKind(x); }, COREWEBVIEW2_KEY_EVENT_KIND_KEY_UP);
            const UINT key = asked<UINT>([&](UINT* x) { return a->get_VirtualKey(x); });
            return kind == COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN && heard->key(key) ? a->put_Handled(TRUE) : S_OK;
        }).Get(), &t));

    // Windows has already said where it goes, and WebView2 picked a name that's free there.
    if (const auto v = as<ICoreWebView2_4>())
        added(v->add_DownloadStarting(Callback<ICoreWebView2DownloadStartingEventHandler>([heard](ICoreWebView2*, ICoreWebView2DownloadStartingEventArgs* a) {
            ComPtr<ICoreWebView2DownloadOperation> o;
            if (!heard->saved || FAILED(a->get_DownloadOperation(&o))) return a->put_Cancel(TRUE);
            a->put_Handled(TRUE);
            EventRegistrationToken not_needed{};
            return o->add_StateChanged(Callback<ICoreWebView2StateChangedEventHandler>([heard](ICoreWebView2DownloadOperation* d, IUnknown*) {
                if (asked<COREWEBVIEW2_DOWNLOAD_STATE>([&](auto* x) { return d->get_State(x); }) == COREWEBVIEW2_DOWNLOAD_STATE_COMPLETED) heard->saved(from_utf8(text_from([&](wchar_t** x) { return d->get_ResultFilePath(x); })));
                return S_OK;
            }).Get(), &not_needed);
        }).Get(), &t));

    if (look_.may_load) {
        // Every request it makes, not only whole pages; an older WebView2 doesn't tell of its workers'.
        const auto v = as<ICoreWebView2_22>();
        if (v) added(v->AddWebResourceRequestedFilterWithRequestSourceKinds(L"*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL, COREWEBVIEW2_WEB_RESOURCE_REQUEST_SOURCE_KINDS_ALL));
        else added(web_->AddWebResourceRequestedFilter(L"*", COREWEBVIEW2_WEB_RESOURCE_CONTEXT_ALL));
        added(web_->add_WebResourceRequested(Callback<ICoreWebView2WebResourceRequestedEventHandler>([may = look_.may_load, browser = look_.browser](ICoreWebView2*, ICoreWebView2WebResourceRequestedEventArgs* a) {
            ComPtr<ICoreWebView2WebResourceRequest> r;
            if (SUCCEEDED(a->get_Request(&r)) && may(text_from([&](wchar_t** x) { return r->get_Uri(x); }))) return S_OK;
            ComPtr<ICoreWebView2WebResourceResponse> no;
            const HRESULT is = browser->CreateWebResourceResponse(nullptr, 403, L"Blocked", L"", &no);
            return SUCCEEDED(is) ? a->put_Response(no.Get()) : is;
        }).Get(), &t));
    }
    return all;
}

// ─── What it's told ───

void View::load(const std::string& url) {
    if (web_) web_->Navigate(wide(url).c_str());
}
void View::show_page(const std::string& html) {
    if (web_) web_->NavigateToString(wide(html).c_str());
}
bool View::reload() { return web_ && SUCCEEDED(web_->Reload()); }
void View::back() {
    if (web_) web_->GoBack();
}
bool View::can_go_back() const {
    return web_ && asked<BOOL>([&](BOOL* x) { return web_->get_CanGoBack(x); });
}
std::string View::url() const {
    return web_ ? text_from([&](wchar_t** x) { return web_->get_Source(x); }) : "";
}
void View::run(const std::string& script, std::function<void(std::string)> then) {
    if (!web_) return then ? then("") : void();
    web_->ExecuteScript(wide(script).c_str(), then ? Callback<ICoreWebView2ExecuteScriptCompletedHandler>([then = std::move(then)](HRESULT is, LPCWSTR said) {
        then(SUCCEEDED(is) && said ? win::narrow(said) : "");
        return S_OK;
    }).Get() : nullptr);
}
void View::bounds(const RECT& r) {
    bounds_ = r;
    if (controller_) controller_->put_Bounds(r);
}
void View::visible(bool on) {
    visible_ = on;
    if (controller_) controller_->put_IsVisible(on);
}
void View::focus() {
    if (controller_) controller_->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
}
void View::placed() {
    if (controller_) controller_->NotifyParentWindowPositionChanged();
}
void View::zoom(double z) {
    if (controller_) controller_->put_ZoomFactor(z);
}
void View::tools() {
    if (web_) web_->OpenDevToolsWindow();
}
void View::rest(bool on) {
#ifdef STORM_PROBE
    // For measuring what it's worth.
    if (win::environment(L"STORM_LOW") != L"1") return;
#endif
    if (const auto v = as<ICoreWebView2_19>()) v->put_MemoryUsageTargetLevel(on ? COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW : COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL);
}
bool View::is_audible() const {
    const auto v = as<ICoreWebView2_8>();
    return v && asked<BOOL>([&](BOOL* x) { return v->get_IsDocumentPlayingAudio(x); });
}

/// Takes over a sign-in. The value goes nowhere else.
bool View::set_cookie(const std::string& host, const moving::Cookie& c) {
    ComPtr<ICoreWebView2CookieManager> all;
    ComPtr<ICoreWebView2Cookie> made;
    const auto v = as<ICoreWebView2_2>();
    if (!v || FAILED(v->get_CookieManager(&all)) || FAILED(all->CreateCookie(wide(c.name).c_str(), wide(c.value).c_str(), wide(host).c_str(), wide(c.path).c_str(), &made))) return false;
    using enum moving::Cookie::SameSite;
    HRESULT is = made->put_IsSecure(c.secure);
    if (SUCCEEDED(is)) is = made->put_IsHttpOnly(c.http_only);
    if (SUCCEEDED(is) && c.expires) is = made->put_Expires(static_cast<double>(*c.expires));
    if (SUCCEEDED(is) && c.same_site != Unsaid) is = made->put_SameSite(c.same_site == Lax ? COREWEBVIEW2_COOKIE_SAME_SITE_KIND_LAX : c.same_site == Strict ? COREWEBVIEW2_COOKIE_SAME_SITE_KIND_STRICT : COREWEBVIEW2_COOKIE_SAME_SITE_KIND_NONE);
    return SUCCEEDED(is) && SUCCEEDED(all->AddOrUpdateCookie(made.Get()));
}
void View::cookies(const std::string& url, std::function<void(std::vector<ComPtr<ICoreWebView2Cookie>>)> then) {
    ComPtr<ICoreWebView2CookieManager> all;
    const auto v = as<ICoreWebView2_2>();
    const auto got = [then](HRESULT is, ICoreWebView2CookieList* list) {
        std::vector<ComPtr<ICoreWebView2Cookie>> out;
        const UINT n = SUCCEEDED(is) && list ? asked<UINT>([&](UINT* x) { return list->get_Count(x); }) : 0;
        for (UINT i = 0; i < n; i++)
            if (ComPtr<ICoreWebView2Cookie> c; SUCCEEDED(list->GetValueAtIndex(i, &c)) && c) out.push_back(c);
        then(std::move(out));
        return S_OK;
    };
    if (!v || FAILED(v->get_CookieManager(&all)) || FAILED(all->GetCookies(wide(url).c_str(), Callback<ICoreWebView2GetCookiesCompletedHandler>(got).Get()))) then({});
}
}
