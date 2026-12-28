// The one thread that has the windows. Whatever happens anywhere (a click, a page's message, an answer from the network) comes
// to the app as a task here, and tasks run one after the other: also while one of them waits for somebody to answer a
// question, none runs in the middle of another.
#pragma once
#include <functional>
#include <memory>
#include <windows.h>

namespace storm {
class App;

class Loop {
    struct Tasks;

public:
    using Task = std::function<void(App&)>;
    /// Any thread's way to the app. When the app has ended, what's sent is dropped.
    class To {
    public:
        void operator()(Task t) const;

    private:
        friend class Loop;
        explicit To(std::shared_ptr<Tasks> tasks) : tasks_(std::move(tasks)) {}
        std::shared_ptr<Tasks> tasks_;
    };

    Loop();
    ~Loop();
    Loop(const Loop&) = delete;
    Loop& operator=(const Loop&) = delete;

    To to() const { return To(tasks_); }
    /// Out of sight, for what Windows wants a window for (the icon beside the clock).
    HWND window() const { return window_; }
    /// Messages to it that aren't the loop's own.
    std::function<bool(UINT, WPARAM, LPARAM)> on_message;

    void run(App& app);
    void end() { PostQuitMessage(0); }

private:
    void work();
    static LRESULT CALLBACK hear(HWND w, UINT what, WPARAM a, LPARAM b);

    std::shared_ptr<Tasks> tasks_;
    HWND window_ = nullptr;
    App* app_ = nullptr;
    bool working_ = false;
};

/// A window class of the app's own, made once. The window finds its object in GWLP_USERDATA.
ATOM window_class(const wchar_t* name, WNDPROC hear);
}
