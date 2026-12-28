#include "settings.h"

namespace storm::settings {
std::optional<Patch> patch(const Json& v) {
    if (!v.is_object() || v.empty()) return {};
    Patch p;
    for (const auto& [key, value] : v.items()) {
        const auto on = bool_of(value);
        if (!on) return {};
        if (key == "closeToTray") p.close_to_tray = on;
        else if (key == "launchAtLogin") p.launch_at_login = on;
        else return {};
    }
    return p;
}

Store::Store(fs::path file) : file_(std::move(file)), all_(parse(read_file(file_).value_or(""))) {
    if (!all_.is_object()) all_ = Json::object();
}

Settings Store::get() const {
    const Settings d;
    const auto is = [&](const char* key, bool otherwise) { return bool_of(field(all_, key)).value_or(otherwise); };
    return {is("closeToTray", d.close_to_tray), is("launchAtLogin", d.launch_at_login), is("trayHintShown", d.tray_hint_shown), is("putAway", d.put_away)};
}

bool Store::set(const Settings& s) {
    all_["closeToTray"] = s.close_to_tray;
    all_["launchAtLogin"] = s.launch_at_login;
    all_["trayHintShown"] = s.tray_hint_shown;
    return write_whole(file_, all_.dump(2, ' ', false, Json::error_handler_t::replace));
}
}
