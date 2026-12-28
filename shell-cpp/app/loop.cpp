#include "loop.h"
#include "resources.h"
#include <deque>
#include <mutex>

namespace storm {
namespace {
constexpr UINT WM_WORK = WM_APP;
}

struct Loop::Tasks {
    std::mutex lock;
    std::deque<Task> all;
    /// None when the app has ended.
    HWND window = nullptr;
};

void Loop::To::operator()(Task t) const {
    const std::lock_guard l(tasks_->lock);
    if (!tasks_->window) return;
    tasks_->all.push_back(std::move(t));
    PostMessageW(tasks_->window, WM_WORK, 0, 0);
}

ATOM window_class(const wchar_t* name, WNDPROC hear) {
    WNDCLASSEXW c{};
    c.cbSize = sizeof c;
    c.lpfnWndProc = hear;
    c.hInstance = GetModuleHandleW(nullptr);
    c.hIcon = LoadIconW(c.hInstance, MAKEINTRESOURCEW(RES_WINDOW_ICON));
    c.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    c.lpszClassName = name;
    return RegisterClassExW(&c);
}

Loop::Loop() : tasks_(std::make_shared<Tasks>()) {
    static const ATOM kind = window_class(L"StormCentral.Loop", hear);
    window_ = CreateWindowExW(WS_EX_TOOLWINDOW, MAKEINTATOM(kind), L"", WS_POPUP, 0, 0, 0, 0, nullptr, nullptr, GetModuleHandleW(nullptr), this);
    tasks_->window = window_;
}
Loop::~Loop() {
    std::deque<Task> left;
    {
        const std::lock_guard l(tasks_->lock);
        tasks_->window = nullptr;
        // Outside the lock: a task that goes may give something back that says so.
        left.swap(tasks_->all);
    }
    SetWindowLongPtrW(window_, GWLP_USERDATA, 0);
    DestroyWindow(window_);
}

LRESULT CALLBACK Loop::hear(HWND w, UINT what, WPARAM a, LPARAM b) {
    if (what == WM_NCCREATE) SetWindowLongPtrW(w, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(reinterpret_cast<const CREATESTRUCTW*>(b)->lpCreateParams));
    if (auto* me = reinterpret_cast<Loop*>(GetWindowLongPtrW(w, GWLP_USERDATA))) {
        if (what == WM_WORK) return me->work(), 0;
        // Whoever closes all windows of a program means those one can see.
        if (what == WM_CLOSE) return 0;
        if (me->on_message && me->on_message(what, a, b)) return 0;
    }
    return DefWindowProcW(w, what, a, b);
}

void Loop::work() {
    // One that asks a question lets Windows call this again meanwhile: the rest waits for its end.
    if (working_ || !app_) return;
    working_ = true;
    for (;;) {
        Task next;
        {
            const std::lock_guard l(tasks_->lock);
            if (tasks_->all.empty()) break;
            next = std::move(tasks_->all.front());
            tasks_->all.pop_front();
        }
        next(*app_);
    }
    working_ = false;
}

void Loop::run(App& app) {
    app_ = &app;
    PostMessageW(window_, WM_WORK, 0, 0);
    MSG m;
    while (GetMessageW(&m, nullptr, 0, 0) > 0) {
        TranslateMessage(&m);
        DispatchMessageW(&m);
    }
    app_ = nullptr;
}
}
