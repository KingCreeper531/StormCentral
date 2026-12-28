// Notifications, as Windows shows them.
#pragma once
#include "bridge.h"
#include <functional>
#include <memory>

namespace storm {
/// What Windows draws. A warning stays until it's closed: that's a reminder, and one needs a button to be one.
std::string toast_xml(const bridge::Note& n, std::string_view dismiss);

class Notes {
public:
    /// Called on a thread of Windows': "click", "close", "show" or "error", and of which.
    using Say = std::function<void(uint64_t id, const char* what)>;
    Notes(const Log& log, bool from_store, Say say);
    ~Notes();
    Notes(const Notes&) = delete;
    Notes& operator=(const Notes&) = delete;

    /// False when Windows won't.
    bool show(const bridge::Note& n);
    void close(uint64_t id);
    /// The shell's own, without a sound.
    void own(std::string_view title, std::string_view body);

private:
    struct Toasts;
    void try_show(const bridge::Note& n);

    Log log_;
    Say say_;
    std::unique_ptr<Toasts> toasts_;
};
}
