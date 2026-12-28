// The pages of the shell's own: while the app loads, when it can't be reached, and the bar above an outside page. They load
// nothing, and everything in them that isn't ours goes in as text.
#pragma once
#include "address.h"

namespace storm::pages {
struct Color {
    uint8_t r = 0, g = 0, b = 0;
    bool operator==(const Color&) const = default;
};
/// The app's dark frame (FRAME_COLOR in src/lib/theme.ts): windows while their page loads.
inline constexpr Color FRAME{0x10, 0x1c, 0x34};
/// A pop-out has no frame, only the dark page (--color-page in globals.css).
inline constexpr Color PAGE{0x0e, 0x0f, 0x11};

/// Spanish when the system's first language is ("es-MX"), else English.
bool is_spanish(std::string_view language);
std::string escape(std::string_view text);

std::string splash(bool spanish);
/// In place of the app when it can't be loaded. The weather service's warnings come first; the link opens in the browser.
/// It looks every 15 seconds whether the app is there again: at login the network often comes after the app, and a page that
/// waits for somebody to press a button watches for no warnings.
std::string offline(std::string_view url, std::string_view reason, bool spanish);

inline constexpr int BAR_HEIGHT = 52;
/// Where the bar's buttons lead: nowhere. They're links that the shell catches.
inline constexpr std::string_view ACTION = "https://bar.invalid/";
/// The bar in the color the app's own frame has, whatever theme set it, with text that reads on it.
std::string bar(const address::OutsideRequest& r);
Color back_color(const std::optional<std::string>& bar);
bool reads_dark_on(Color back);
/// What the bar says now. Only data goes in, as text: an address can't become part of the bar.
std::string bar_state(std::string_view at, bool can_go_back, bool failed, bool spanish);
}
