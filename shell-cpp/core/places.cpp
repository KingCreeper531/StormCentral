#include "places.h"
#include "json.h"
#include <algorithm>
#include <cmath>

namespace storm::places {
namespace {
int times(int n, double k) { return static_cast<int>(std::lround(n * k)); }

std::optional<Rect> rect(const Json& v) {
    std::optional<int> n[4];
    constexpr const char* keys[] = {"x", "y", "width", "height"};
    for (int i = 0; i < 4; i++) {
        const auto& f = field(v, keys[i]);
        if (!f.is_number() || !(std::abs(f.get<double>()) < 100'000)) return {};
        n[i] = static_cast<int>(std::lround(f.get<double>()));
    }
    return Rect{*n[0], *n[1], *n[2], *n[3]};
}

/// Enough of the window, and its title bar, is on a monitor to take hold of it.
bool within_reach(const Rect& r, std::span<const Monitor> monitors) {
    return std::ranges::any_of(monitors, [&](const Monitor& m) {
        const Rect& a = m.area;
        return r.x < a.x + a.width - 64 && r.x + r.width > a.x + 64 && r.y >= a.y - 8 && r.y < a.y + a.height - 64;
    });
}

Rect middle(const Rect& a, int width, int height) { return {a.x + (a.width - width) / 2, a.y + (a.height - height) / 2, width, height}; }

const Monitor* other_than(size_t home, std::span<const Monitor> monitors) {
    for (size_t i = 0; i < monitors.size(); i++)
        if (i != home) return &monitors[i];
    return nullptr;
}
}

std::optional<Saved> read(std::string_view text, std::span<const Monitor> monitors) {
    const Json v = parse(text);
    const bool maximized = is_true(field(v, "maximized"));
    const auto place = [&](const Rect& r, double scale) -> std::optional<Saved> {
        if (r.width < 320 * scale || r.height < 240 * scale || !within_reach(r, monitors)) return {};
        return Saved{r, maximized};
    };
    if (const auto at = rect(field(v, "at"))) return place(*at, 1);
    const auto r = rect(field(v, "bounds"));
    if (!r) return {};
    // One scale for all monitors is the usual case; with several the size is right for the first, and the check above decides.
    const double k = monitors.empty() ? 1 : monitors.front().scale;
    return place({times(r->x, k), times(r->y, k), times(r->width, k), times(r->height, k)}, k);
}

std::string write(const Saved& s, double scale) {
    const auto as_json = [&](double k) { return Json{{"x", times(s.rect.x, k)}, {"y", times(s.rect.y, k)}, {"width", times(s.rect.width, k)}, {"height", times(s.rect.height, k)}}; };
    return say(Json{{"bounds", as_json(1 / scale)}, {"maximized", s.maximized}, {"at", as_json(1)}});
}

Rect first(const Monitor& m) { return middle(m.area, std::min(times(1440, m.scale), m.area.width), std::min(times(900, m.scale), m.area.height)); }
Rect reading(const Monitor& m, int height) { return middle(m.area, std::min(times(1100, m.scale), m.area.width), std::min(times(height, m.scale), m.area.height)); }

std::optional<Saved> popout(size_t home, std::span<const Monitor> monitors) {
    if (monitors.empty()) return {};
    const Monitor* other = other_than(home, monitors);
    return Saved{reading(other ? *other : monitors.front(), 820), other != nullptr};
}

std::optional<Rect> picture(bool tall, size_t home, std::span<const Monitor> monitors) {
    if (monitors.empty()) return {};
    const Monitor* other = other_than(home, monitors);
    const Rect& a = (other ? *other : monitors.front()).area;
    const int w = tall ? 1080 : 1920, h = tall ? 1920 : 1080;
    const double k = std::min({1.0, a.width * 0.9 / w, a.height * 0.86 / h});
    return middle(a, times(w, k), times(h, k));
}

std::optional<Saved> picture_again(std::optional<Saved> s, bool tall) { return s && (s->rect.height > s->rect.width) == tall ? s : std::nullopt; }

size_t monitor_of(const Rect& r, std::span<const Monitor> monitors) {
    size_t best = 0;
    int64_t most = 0;
    for (size_t i = 0; i < monitors.size(); i++) {
        const Rect& a = monitors[i].area;
        const int64_t w = std::min(r.x + r.width, a.x + a.width) - std::max(r.x, a.x), h = std::min(r.y + r.height, a.y + a.height) - std::max(r.y, a.y);
        if (w > 0 && h > 0 && w * h > most) most = w * h, best = i;
    }
    return best;
}
}
