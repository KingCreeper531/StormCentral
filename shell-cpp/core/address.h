// Which addresses may be shown where: the app's own in its windows, others in the window for outside pages, the rest nowhere.
#pragma once
#include "json.h"
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace storm::address {
/// Scheme, host and port, as the web compares them. None for addresses without one (data:, about:).
std::optional<std::string> origin(std::string_view address);

/// The addresses the app itself is shown from: the site, and its backup when the site can't be reached.
class Home {
public:
    /// None when the site's address is none.
    static std::optional<Home> of(std::string_view url, std::string_view backup = {});
    const std::string& url() const { return url_; }
    const std::string& origin() const { return origins_.front(); }
    /// A page of the app.
    bool has(std::string_view address) const;
    /// The site itself, which alone may use the bridge and gets what the old app kept: the backup is the website.
    bool is_main(std::string_view address) const;

private:
    std::string url_;
    std::vector<std::string> origins_;
};

/// What the person's own browser or mail program may be asked to open.
std::optional<std::string> for_browser(std::string_view address);
/// An https address without a name and password in it: the only kind that's downloaded or opened from a release.
std::optional<std::string> https(std::string_view address);
/// The https address to open in the window for outside pages, or none.
std::optional<std::string> outside(std::string_view address);
/// Whether an outside page may load something from there: https, and nothing of this computer or the home network.
bool outside_may_load(std::string_view address);

struct Parts {
    std::string host, rest;
    bool operator==(const Parts&) const = default;
};
/// The site, and what comes after it. A name in other letters stays spelled out (xn--…), so none can pass for another.
std::optional<Parts> parts(std::string_view address);

struct OutsideRequest {
    std::string url;
    std::optional<std::string> bar;
    bool spanish = false;
    bool operator==(const OutsideRequest&) const = default;
};
/// What the page sent over the bridge, checked.
std::optional<OutsideRequest> outside_request(const Json& value);

/// `/pro-window?view=p2` is the pop-out "p2" (a pane, or "panel"), `/broadcast?desk=…` the picture on air.
std::optional<std::string> popout_key(const Home& home, std::string_view address);
}
