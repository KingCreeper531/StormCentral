// What the page may put into the tray: short texts and a small square picture, checked before anything decodes it.
#pragma once
#include "json.h"

namespace storm::tray {
struct Status {
    std::string text, tooltip;
    /// A PNG, 16 to 64 pixels square.
    std::optional<std::string> icon;
    bool operator==(const Status&) const = default;
};
/// None if anything is off.
std::optional<Status> status(const Json& value);
/// Windows shows 127 characters.
std::string tooltip(const Status& s, size_t most = 127);
}
