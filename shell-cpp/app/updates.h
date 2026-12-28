// New versions. The installer is downloaded and checked against the feed that the Electron app reads as well (latest.yml),
// and runs when the app quits. The Store's version is updated by the Store.
#pragma once
#include "json.h"
#include "releases.h"
#include "files.h"
#include <chrono>
#include <functional>
#include <memory>
#include <mutex>

namespace storm {
class Updates : public std::enable_shared_from_this<Updates> {
public:
    /// Built by somebody for themselves; the Store's; the installed one.
    enum class How { Not, Store, Installs };
    /// Told on a thread of its own when one is downloaded and checked.
    using Ready = std::function<void(const std::string& version)>;
    static std::shared_ptr<Updates> of(How how, fs::path dir, const Log& log, Ready ready) { return std::shared_ptr<Updates>(new Updates(how, std::move(dir), log, std::move(ready))); }

    /// Now and every four hours.
    void start();
    /// For Settings: the answer as desktop/updater.mjs gives it. Takes as long as the network does.
    Json status();
    /// The installer, and none of it when it's been started already.
    std::optional<fs::path> ready();
    /// It runs: nothing more of this.
    void started();

private:
    Updates(How how, fs::path dir, const Log& log, Ready ready);
    /// False when nobody answered.
    bool look(bool asked);
    /// Why it couldn't, or nothing.
    std::string look_for_installer();
    std::string fetch(const releases::Update& u, fs::path& to) const;

    const How how_;
    const fs::path dir_;
    const Log log_;
    const Ready say_;
    std::mutex lock_;
    std::string latest_;
    bool downloading_ = false, started_ = false;
    std::optional<fs::path> ready_;
    std::optional<std::chrono::steady_clock::time_point> looked_;
};
}
