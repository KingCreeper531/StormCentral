// What was told while the page was put away, between its storage and the watcher (src/native/desktop/watch.ts).
#pragma once
#include "json.h"
#include <map>

namespace storm::told {
/// The part of the page's storage that is about warnings, as a list of pairs. In the same instant the page can't tell of
/// anything any more: what it told is in the storage by then (alerting/engine notes each at once), and what it would tell now
/// is the watcher's to tell. STAYS gives it back.
inline constexpr std::string_view READ = R"js((()=>{try{const all=JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("stormcentral:alerts:")));const own=window.Notification;window.__stormStays=()=>{window.Notification=own;delete window.__stormStays};window.Notification=class{static permission="denied";static requestPermission(){return Promise.resolve("denied")}constructor(){throw new Error("the app tells now")}};return all}catch{return ""}})())js";
inline constexpr std::string_view STAYS = "window.__stormStays?.()";
/// A page in a window that's hidden or minimized isn't told so by the web view, and would draw its map for nobody. This tells
/// it, as a browser does, and only one whose checks don't lean on being seen: those leave the note that the watcher goes by.
std::string seen(bool is);

/// None: that entry is gone.
using Kept = std::map<std::string, std::optional<std::string>>;

/// The answer to READ: a text that is JSON (as a web view gives it, once more as JSON). None when the page couldn't say.
std::optional<std::map<std::string, std::string>> read(std::string_view answer);
/// Puts it into the page's storage before the page's own code runs. `once` is a word for this one time: a page that's loaded
/// again in the same window has written its own since.
std::optional<std::string> script(std::string_view origin, const Kept& kept, std::string_view once);

Json to_json(const Kept& kept);
Kept from_json(const Json& v);
}
