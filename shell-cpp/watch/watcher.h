// Looks for warnings while the window is closed to the tray. The page is put away then, and the browser with it, which takes
// hundreds of megabytes; its own checks go on here (src/native/desktop/watch.ts, one script), in an engine of a few. What
// that script gets from outside is `host` in src/native/desktop/host.ts, and nothing else: no files, no programs.
#pragma once
#include "json.h"
#include <atomic>
#include <chrono>
#include <functional>
#include <map>
#include <memory>
#include <thread>
#include <vector>

namespace storm::watch {
struct Answer {
    int status = 0;
    /// The few headers the checks read: JSON, a list of pairs.
    std::string headers = "[]";
    std::string body;
};
struct Question {
    std::string url;
    std::map<std::string, std::string> headers;
    /// The sign-in, for the app's own server alone.
    std::string cookie;
};

/// What the app does for the script. Called from the watcher's own threads.
struct Around {
    virtual ~Around() = default;
    /// None: no answer. Takes as long as the network does; several at once.
    virtual std::optional<Answer> ask(const Question& q) = 0;
    /// False when the system didn't show it.
    virtual bool notify(const Json& note) = 0;
    virtual void close(const std::string& tag) = 0;
    /// Text, hover text, label and badge for the icon.
    virtual void tray(const std::string& words) = 0;
    /// Something that the page has to know when it's back.
    virtual void keep(const std::string& key, const std::optional<std::string>& value) = 0;
    virtual void log(const std::string& line) = 0;
    /// It watches from now on. Or it can't by what the page left, or can't any more: then the page has to.
    virtual void ready() = 0;
    virtual void broken(const std::string& why) = 0;
};

/// What it starts with.
struct From {
    std::string script;
    /// The app's own server.
    std::string site;
    /// The page's storage, as far as it's about warnings.
    std::map<std::string, std::string> saved;
    std::string cookie;
    /// Notifications that are still there: tag, title, body, and when they were shown (ms since 1970).
    std::vector<Json> showing;
};

/// Encrypted only, but for the app's own server (a test's is on this computer).
bool may_ask(std::string_view url, std::string_view site);

class Inbox;

class Watcher {
public:
    Watcher(From from, std::shared_ptr<Around> around);
    /// Ends it, and waits until it has: from then on only the page tells of a warning.
    ~Watcher();
    /// The notification isn't on the screen any more.
    void gone(const std::string& tag);
    /// How long ago it last went round. It does so every few seconds.
    std::chrono::milliseconds silent() const;

private:
    std::shared_ptr<Inbox> inbox_;
    std::thread thread_;
};
}
