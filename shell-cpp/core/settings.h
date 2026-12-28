// The desktop app's own settings, in the same settings.json as before (desktop/settings.mjs). A missing or hand-edited file
// falls back to the defaults field by field.
#pragma once
#include "files.h"
#include "json.h"

namespace storm::settings {
struct Settings {
    bool close_to_tray = true;
    bool launch_at_login = false;
    bool tray_hint_shown = false;
    /// The page put away in the tray. Only in the file: false, and the page stays.
    bool put_away = true;
    bool operator==(const Settings&) const = default;
};

/// What the page may change.
struct Patch {
    std::optional<bool> close_to_tray, launch_at_login;
    bool operator==(const Patch&) const = default;
};
/// An object with nothing in it but settings the page may change, each true or false. None if anything is off.
std::optional<Patch> patch(const Json& value);

class Store {
public:
    explicit Store(fs::path file);
    Settings get() const;
    /// False when it couldn't be written; it counts until the app ends all the same.
    bool set(const Settings& s);

private:
    fs::path file_;
    /// Also what this version doesn't know: the old app may come back.
    Json all_;
};
}
