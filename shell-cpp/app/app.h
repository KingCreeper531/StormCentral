// Storm Central for Windows: a window with the system's own web view and the hosted app in it. What the page may ask for is in
// core/bridge.h. Closing the window can leave the app in the tray, where it goes on watching for warnings.
#pragma once
#include "instance.h"
#include "notes.h"
#include "outside.h"
#include "panes.h"
#include "rest.h"
#include "tray_icon.h"
#include "updates.h"

namespace storm {
/// Where the app keeps its things: where the Electron app did, and beside other programs' caches, not in the folder that
/// follows people from PC to PC on a company's network.
struct Folder {
    fs::path data, web, downloads, logs;
    static Folder here();
};

class App {
public:
    App(Loop& loop, address::Home home, Folder at, const Log& log);
    void start(bool hidden);
    void end();

    // ─── What comes (Loop::To brings it) ───
    void close(WindowId id);
    void moved(WindowId id);
    void title(WindowId id, const std::string& t);
    void to_front(WindowId id);
    void new_window(const std::shared_ptr<NewWindow>& w);
    void load(const std::string& url);
    void again(const StartWords& args);
    void note(uint64_t id, const char* what);
    void menu(const std::string& id);
    void update_ready(const std::string& version);
    /// Every half minute: places of windows, and whether what watches still lives.
    void look();

    void watcher_ready();
    void watcher_broken(const std::string& why);
    bool watcher_tells(bridge::Note n);
    void watcher_closes(const std::string& tag);
    void draw_tray(const tray::Status& s) { if (tray_) tray_->set(s); }

    Panes& panes() { return panes_; }
    Outside* outside(WindowId id) const { return outside_ && outside_->id == id ? outside_.get() : nullptr; }

#ifdef STORM_TESTS
    void test(const Json& what, std::function<void(std::string)> say);
#endif

private:
    using Clock = std::chrono::steady_clock;
    enum class Stage { Splash, App, Backup, Offline };
    struct Main : Frame {
        using Frame::Frame;
        std::string word;
        Stage stage = Stage::Splash;
        /// When the page last said something.
        Clock::time_point heard = Clock::now();
        bool maximized = false, minimized = false;
    };
    /// What came along from the Electron app, for the first page and for what the person is told.
    struct Moving {
        std::string script;
        std::vector<moving::Cookie> cookies;
        bool lost_places = false, lost_sign_in = false;
        /// Said, or nothing to say.
        bool done = false;
    };

    void bring_along();
    void came_along(int64_t n, const std::vector<std::string>& lost);

    void open_main(bool hidden);
    View::Heard hear_main(WindowId id);
    /// `f` with the main window, if it's still that one by then.
    template <class F> auto main_does(WindowId id, F f) const;
    void main_ready(HRESULT is);
    void show_main();
    void hide_main();
    void close_main();
    void loaded(const std::string& url);
    void failed(const std::string& url, const std::string& why);
    void gone(bool all, const std::string& why);
    void heard(const std::string& from, const std::string& text);
    void answer(uint64_t id, const bridge::Ask& ask);
    void ask_pane(WindowId id);
    /// The page rests while nobody can see it, but for its checks.
    void tell_seen(bool is);
    /// To the page.
    void say(const std::string& script);

    bool keeps_running() const;
    void rest_soon();
    bool may_rest() const;
    void read_page();

    Json settings() const;
    void set(const settings::Patch& p);
    void hint_once();
    void zoom(double by);
    void checked(const Json& status);
    bool install();
    /// Someone is on air and wants to stay there: the picture would go with the app, and viewers see it.
    bool stays_on_air();
    void quit();
    /// What questions are asked over.
    HWND over() const { return main_ && main_->window.is_visible() ? main_->window.get() : nullptr; }

    Loop& loop_;
    const address::Home home_;
    const Folder at_;
    const Log log_;
    Notes notes_;
    settings::Store store_;
    std::shared_ptr<Updates> updates_;
    Moving moving_;
    Rest rest_;
    std::unique_ptr<TrayIcon> tray_;
    /// Where the main window is, or was.
    std::optional<places::Rect> main_at_;
    Panes panes_;
    std::unique_ptr<Outside> outside_;
    std::unique_ptr<Main> main_;
    Clock::time_point looked_ = Clock::now();
    std::vector<Clock::time_point> gone_;
};
}
