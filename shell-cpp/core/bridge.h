// The page's only door into the shell: `window.stormcentralDesktop`, with the same functions as desktop/preload.cjs. The
// page's side (shell/core/src/bridge.js) copies arguments field by field; this side checks them again, and who asks.
#pragma once
#include "address.h"
#include "settings.h"
#include "tray.h"
#include <expected>
#include <variant>

namespace storm::bridge {
/// bridge.js, for one window of one start: `token` is a word only that window's own page gets.
std::string script(std::string_view token, std::string_view origin, bool tests);
/// pane.js, for a pop-out: no way into the shell but closing its own window and coming to the front.
std::string pane_script(std::string_view token);

/// Answers for the page. The value is ours, never the page's own words back.
std::string answer(uint64_t id, const Json& value);
std::string refusal(uint64_t id, std::string_view why);
/// Something about a notification: "click", "close", "show" or "error".
std::string told(uint64_t id, std::string_view what);

struct Note {
    uint64_t id = 0;
    std::string title, body;
    /// A new one with the same tag takes the old one's place.
    std::string tag;
    bool silent = false;
    /// Until somebody closes it: a warning.
    bool stays = false;
};

namespace ask {
struct ShowWindow {};
struct GetSettings {};
struct CheckUpdates {};
struct InstallUpdate {};
/// None when that address may not be opened.
struct OpenOutside { std::optional<address::OutsideRequest> what; };
struct CloseNote { uint64_t id; };
/// The page's clocks still run: said every half minute, also while nobody sees the window.
struct Alive {};
/// What the old app kept is in the page's storage now: how many entries, and which there was no room for.
struct Moved { int64_t n; std::vector<std::string> lost; };
}
using Ask = std::variant<tray::Status, ask::ShowWindow, ask::GetSettings, settings::Patch, ask::CheckUpdates, ask::InstallUpdate, ask::OpenOutside, Note, ask::CloseNote, ask::Alive, ask::Moved>;

struct Heard { uint64_t id; Ask ask; };
/// Without an id it isn't from the app's own page, and gets no answer; with one, it asked for nothing that can be done.
struct Refused { std::optional<uint64_t> id; std::string_view why; };

/// `from` is the address the web view itself says the message came from.
std::expected<Heard, Refused> hear(std::string_view message, std::string_view from, std::string_view token, const address::Home& home);

enum class PaneAsk { Close, Front };
std::optional<PaneAsk> hear_pane(std::string_view message, std::string_view from, std::string_view token, const address::Home& home);
}
