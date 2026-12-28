// What was told while the page was put away, between its storage and the watcher (src/native/desktop/watch.ts).
#pragma once
#include "json.h"
#include <map>

namespace storm::told {
/// The part of the page's storage that is about warnings, as a list of pairs.
inline constexpr std::string_view READ = R"((()=>{try{return JSON.stringify(Object.entries(localStorage).filter(([k])=>k.startsWith("stormcentral:alerts:")))}catch{return ""}})())";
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
