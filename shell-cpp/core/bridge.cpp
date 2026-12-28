#include "bridge.h"
#include "texts.h"
#include "utf8.h"
#include <format>

namespace storm::bridge {
namespace {
void put(std::string& in, std::string_view name, std::string_view value) {
    for (size_t at = 0; (at = in.find(name, at)) != in.npos; at += value.size()) in.replace(at, name.size(), value);
}
std::string quoted(std::string_view s) { return say(Json(s)); }
std::string words(const Json& with, const char* key, size_t most) { return utf8::plain(text_or(field(with, key)), most); }

std::expected<Ask, std::string_view> read(std::string_view what, const Json& with) {
    if (what == "tray") {
        if (auto s = tray::status(with)) return std::move(*s);
        return std::unexpected("Invalid tray status");
    }
    if (what == "show") return ask::ShowWindow{};
    if (what == "getSettings") return ask::GetSettings{};
    if (what == "setSettings") {
        if (const auto p = settings::patch(with)) return *p;
        return std::unexpected("Invalid settings");
    }
    if (what == "checkForUpdates") return ask::CheckUpdates{};
    if (what == "installUpdate") return ask::InstallUpdate{};
    if (what == "outside") return ask::OpenOutside{address::outside_request(with)};
    if (what == "notify") return Note{0, words(with, "title", 200), words(with, "body", 1000), words(with, "tag", 64), is_true(field(with, "silent")), is_true(field(with, "stays"))};
    if (what == "closeNote") {
        if (const auto id = number_of(with)) return ask::CloseNote{*id};
        return std::unexpected("Invalid notification");
    }
    if (what == "alive") return ask::Alive{};
    if (what == "moved") {
        ask::Moved m{0, {}};
        if (const auto& n = field(with, "n"); n.is_number_integer()) m.n = n.get<int64_t>();
        if (const auto& lost = field(with, "lost"); lost.is_array())
            for (const auto& k : lost)
                if (m.lost.size() < 100) m.lost.push_back(utf8::plain(text_or(k), 80));
        return m;
    }
    return std::unexpected("Unknown");
}
}

std::string script(std::string_view token, std::string_view origin, bool tests) {
    std::string s(texts::bridge);
    // WebView2 asks Windows for the place itself.
    put(s, "$PLATFORM", quoted("win32"));
    put(s, "$PLACE", "false");
    put(s, "$TESTS", tests ? "true" : "false");
    put(s, "$ORIGIN", quoted(origin));
    put(s, "$TOKEN", quoted(token));
    return s;
}
std::string pane_script(std::string_view token) {
    std::string s(texts::pane);
    put(s, "$TOKEN", quoted(token));
    return s;
}

std::string answer(uint64_t id, const Json& value) { return std::format("window.__stormShell?.({},true,{})", id, say(value)); }
std::string refusal(uint64_t id, std::string_view why) { return std::format("window.__stormShell?.({},false,{})", id, quoted(why)); }
std::string told(uint64_t id, std::string_view what) { return std::format("window.__stormShell?.(-1,{},{})", quoted(what), id); }

std::expected<Heard, Refused> hear(std::string_view message, std::string_view from, std::string_view token, const address::Home& home) {
    const auto stranger = std::unexpected(Refused{{}, "a stranger"});
    if (!home.has(from) || message.size() > 200'000) return stranger;
    const Json raw = parse(message);
    const auto *said = text_of(field(raw, "token")), *what = text_of(field(raw, "ask"));
    const auto id = number_of(field(raw, "id"));
    if (!said || *said != token || !what || !id) return stranger;
    auto ask = read(*what, field(raw, "with"));
    if (!ask) return std::unexpected(Refused{id, ask.error()});
    if (auto* n = std::get_if<Note>(&*ask)) n->id = *id;
    return Heard{*id, std::move(*ask)};
}

std::optional<PaneAsk> hear_pane(std::string_view message, std::string_view from, std::string_view token, const address::Home& home) {
    if (!home.has(from) || message.size() > 200 || !message.starts_with(token)) return {};
    message.remove_prefix(token.size());
    if (message == " close") return PaneAsk::Close;
    if (message == " front") return PaneAsk::Front;
    return {};
}
}
