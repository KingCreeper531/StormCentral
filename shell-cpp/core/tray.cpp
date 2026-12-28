#include "tray.h"
#include "base64.h"
#include "utf8.h"

namespace storm::tray {
namespace {
/// Without control characters; a new line stays, Windows shows tooltips of several lines.
std::optional<std::string> words(const Json& v) {
    const auto* s = text_of(v);
    if (!s || utf8::units(*s) > 200) return {};
    return std::string(utf8::trim(utf8::plain(*s)));
}

/// Width and height from the file's first bytes, so that a tiny one that unpacks to a huge picture is refused before.
bool is_small_square(std::string_view png) {
    using namespace std::literals;
    if (png.size() < 24 || !png.starts_with("\x89PNG\r\n\x1a\n"sv) || png.substr(12, 4) != "IHDR") return false;
    const auto number = [&](size_t at) {
        uint32_t n = 0;
        for (const char c : png.substr(at, 4)) n = n << 8 | static_cast<unsigned char>(c);
        return n;
    };
    const uint32_t width = number(16);
    return width == number(20) && width >= 16 && width <= 64;
}
}

std::optional<Status> status(const Json& v) {
    auto text = words(field(v, "text")), tip = words(field(v, "tooltip"));
    if (!text || !tip) return {};
    Status s{std::move(*text), std::move(*tip), {}};
    // The dot is in the picture already; only a Mac's menu bar needs it as a word.
    if (v.contains("badge")) {
        const auto badge = text_or(field(v, "badge"));
        if (badge != "red" && badge != "orange") return {};
    }
    if (v.contains("iconDataUrl")) {
        constexpr std::string_view kind = "data:image/png;base64,";
        const auto* url = text_of(field(v, "iconDataUrl"));
        if (!url || url->size() >= 64 * 1024 || !url->starts_with(kind)) return {};
        s.icon = from_base64(std::string_view(*url).substr(kind.size()));
        if (!s.icon || !is_small_square(*s.icon)) return {};
    }
    return s;
}

std::string tooltip(const Status& s, size_t most) { return utf8::cut(s.tooltip.empty() ? "Storm Central" : s.tooltip, most); }
}
