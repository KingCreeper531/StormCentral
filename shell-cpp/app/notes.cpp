#include "notes.h"
#include "install.h"
#include "pages.h"
#include "win.h"
#include "words.h"
#include <algorithm>
#include <format>
#include <map>
#include <winrt/Windows.Data.Xml.Dom.h>
#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.UI.Notifications.h>

namespace storm {
using namespace winrt::Windows::UI::Notifications;

struct Notes::Toasts {
    ToastNotifier with{nullptr};
    /// Held: Windows tells nobody of a click when they're gone.
    std::map<uint64_t, ToastNotification> shown;
};

std::string toast_xml(const bridge::Note& n, std::string_view dismiss) {
    const auto& e = pages::escape;
    return std::format(R"(<toast{}><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual>{}{}</toast>)", n.stays ? R"( scenario="reminder")" : "", e(n.title), e(n.body),
                       n.silent ? R"(<audio silent="true"/>)" : R"(<audio src="ms-winsoundevent:Notification.Default"/>)",
                       n.stays ? std::format(R"(<actions><action content="{}" arguments="dismiss" activationType="system"/></actions>)", e(dismiss)) : "");
}

Notes::Notes(const Log& log, bool from_store, Say say) : log_(log), say_(std::move(say)), toasts_(std::make_unique<Toasts>()) {
    try {
        toasts_->with = from_store ? ToastNotificationManager::CreateToastNotifier() : ToastNotificationManager::CreateToastNotifier(install::APP_ID);
    } catch (const winrt::hresult_error& e) {
        log_.say("notifications: " + winrt::to_string(e.message()));
    }
}
Notes::~Notes() = default;

bool Notes::show(const bridge::Note& n) {
    try {
        try_show(n);
        return true;
    } catch (const winrt::hresult_error& e) {
        // Said as the web does; the page then shows its own (src/lib/alerting).
        log_.say("notification failed: " + winrt::to_string(e.message()));
        say_(n.id, "error");
        return false;
    }
}

void Notes::try_show(const bridge::Note& n) {
    if (!toasts_->with) throw winrt::hresult_error(E_FAIL, L"no notifier");
    winrt::Windows::Data::Xml::Dom::XmlDocument xml;
    xml.LoadXml(winrt::to_hstring(toast_xml(n, words().ok)));
    const ToastNotification t(xml);
    if (!n.tag.empty()) {
        // The same tag takes the old one's place.
        const auto tag = winrt::to_hstring(n.tag);
        t.Tag(tag);
        t.Group(L"storm");
        // Changed words, not news: no banner again.
        if (n.silent && std::ranges::any_of(toasts_->shown, [&](const auto& o) { return o.second.Tag() == tag; })) t.SuppressPopup(true);
    }
    // They run on Windows' own threads, and may after this object is gone: they hold what they need.
    t.Activated([id = n.id, say = say_](const auto&, const auto&) { say(id, "click"); });
    t.Dismissed([id = n.id, say = say_](const auto&, const ToastDismissedEventArgs& a) {
        // Out of time: it's in the notification center, and can still be pressed there.
        if (a.Reason() != ToastDismissalReason::TimedOut) say(id, "close");
    });
    t.Failed([id = n.id, say = say_, log = log_](const auto&, const ToastFailedEventArgs& a) {
        log.say(std::format("notification failed: {:#x}", static_cast<uint32_t>(a.ErrorCode().value)));
        say(id, "error");
    });
    toasts_->with.Show(t);
    if (toasts_->shown.size() > 200) toasts_->shown.clear();
    toasts_->shown.insert_or_assign(n.id, t);
    say_(n.id, "show");
}

void Notes::close(uint64_t id) {
    const auto it = toasts_->shown.find(id);
    if (it == toasts_->shown.end()) return;
    try {
        toasts_->with.Hide(it->second);
    } catch (const winrt::hresult_error&) {
        // It's gone already.
    }
    toasts_->shown.erase(it);
    say_(id, "close");
}

void Notes::own(std::string_view title, std::string_view body) {
    try {
        try_show({0, std::string(title), std::string(body), "shell", true, false});
    } catch (const winrt::hresult_error&) {
        // Nothing hangs on it.
    }
}
}
