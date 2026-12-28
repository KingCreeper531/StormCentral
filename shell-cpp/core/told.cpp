#include "told.h"
#include <format>

namespace storm::told {
std::string seen(bool is) {
    return std::format(R"js((()=>{{if(localStorage.getItem("stormcentral:alerts:watching")==null||(Object.getOwnPropertyDescriptor(document,"hidden")===undefined)==={})return;{}document.dispatchEvent(new Event("visibilitychange"))}})())js", is,
                       is ? "delete document.hidden;delete document.visibilityState;" : R"js(Object.defineProperty(document,"hidden",{configurable:true,get:()=>true});Object.defineProperty(document,"visibilityState",{configurable:true,get:()=>"hidden"});)js");
}

std::optional<std::map<std::string, std::string>> read(std::string_view answer) {
    Json all = parse(answer);
    if (const auto* s = text_of(all)) all = parse(std::string(*s));
    if (!all.is_array()) return {};
    std::map<std::string, std::string> out;
    for (const auto& pair : all) {
        const auto* k = pair.is_array() && pair.size() == 2 ? text_of(pair[0]) : nullptr;
        const auto* v = k ? text_of(pair[1]) : nullptr;
        if (!v) return {};
        out[*k] = *v;
    }
    return out;
}

std::optional<std::string> script(std::string_view origin, const Kept& kept, std::string_view once) {
    if (kept.empty()) return {};
    return std::format(
        R"((()=>{{if(window.top!==window||location.origin!=={0})return;
try{{const once="stormcentral:told";if(sessionStorage.getItem(once)==={2})return;sessionStorage.setItem(once,{2})}}catch{{return}}
for(const[k,v]of Object.entries({1}))try{{if(v==null)localStorage.removeItem(k);else localStorage.setItem(k,v)}}catch{{}}}})();)",
        say(Json(origin)), say(to_json(kept)), say(Json(once)));
}

Json to_json(const Kept& kept) {
    Json o = Json::object();
    for (const auto& [k, v] : kept) o[k] = v ? Json(*v) : Json();
    return o;
}
Kept from_json(const Json& v) {
    Kept kept;
    if (!v.is_object()) return kept;
    for (const auto& [k, x] : v.items()) {
        if (const auto* s = text_of(x)) kept[k] = *s;
        else if (x.is_null()) kept[k] = std::nullopt;
    }
    return kept;
}
}
