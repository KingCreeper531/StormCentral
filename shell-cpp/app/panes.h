// Windows the page opens for itself: Professional mode's panels on other monitors, and Broadcast mode's picture. Every other
// window.open is a link: the app's own opens in the main window, others in the person's browser.
#pragma once
#include "frame.h"

namespace storm {
class Pane : public Frame {
public:
    Pane(const Loop::To& to, const Window::Look& look, fs::path place_file, bool is_picture) : Frame(to, look, std::move(place_file)), picture(is_picture) {}
    const bool picture;
};

class Panes {
public:
    Panes(address::Home home, fs::path data, const Log& log, Loop::To to) : home_(std::move(home)), data_(std::move(data)), log_(log), to_(std::move(to)) {}
    /// The answer to window.open, from any of the app's pages. `main` is where the main window is: a pop-out takes another
    /// monitor.
    void asked(const std::shared_ptr<NewWindow>& w, const std::optional<places::Rect>& main);
    /// Pages of the app stay in its windows; a link to anywhere else opens in the browser.
    std::function<bool(const std::string&)> may_go() const;

    const std::vector<std::unique_ptr<Pane>>& all() const { return open_; }
    Pane* find(WindowId id) const;
    void close(WindowId id);
    /// Panels go and come with the workspace that drives them. The picture on air stays.
    void show_panels(bool on);
    void close_panels();
    void close_all() { open_.clear(); }
    bool on_air() const;
    void write_places();

private:
    void open(const std::string& key, const std::shared_ptr<NewWindow>& w, const std::optional<places::Rect>& main);

    address::Home home_;
    fs::path data_;
    Log log_;
    Loop::To to_;
    std::vector<std::unique_ptr<Pane>> open_;
};
}
