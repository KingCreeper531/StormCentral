#include "json.h"
#include "places.h"
#include "test.h"
#include <cmath>

using namespace storm;
using namespace storm::places;

namespace {
const Monitor left{{0, 0, 1920, 1040}, 1}, right{{1920, 0, 2560, 1400}, 1};
}

TEST(comes_back_where_it_was_if_a_monitor_is_there) {
    const Monitor two[] = {left, right};
    const std::string text = R"({"bounds":{"x":2000,"y":62,"width":1280,"height":900},"maximized":true})";
    CHECK(read(text, two) == Saved{{2000, 62, 1280, 900}, true});
    CHECK(!read(text, std::span(two).first(1)) && !read(text, {}));
    for (const char* bad : {"", "{}", R"({"bounds":{"width":1280,"height":900}})", R"({"bounds":{"x":0,"y":0,"width":12,"height":9}})", R"({"bounds":{"x":1e300,"y":0,"width":1200,"height":900}})", R"({"at":{"x":"0","y":0,"width":1200,"height":900}})"}) CHECK_FOR(bad, !read(bad, two));
}
TEST(turns_the_old_apps_points_into_pixels_and_keeps_its_own_exactly) {
    const Monitor one[] = {{{0, 0, 2880, 1700}, 1.5}};
    const auto old = read(R"({"bounds":{"x":100,"y":50,"width":1201,"height":800},"maximized":false})", one);
    CHECK(old && old->rect == Rect{150, 75, 1802, 1200});
    const auto text = write(*old, 1.5);
    CHECK(read(text, one) == old && parse(text)["bounds"]["width"] == 1201);
}
TEST(a_popout_takes_another_monitor) {
    const Monitor two[] = {left, {{-2560, 0, 2560, 1400}, 1}};
    CHECK(popout(0, two) == Saved{{-1830, 290, 1100, 820}, true});
    CHECK(popout(1, two)->rect.x == 410);
    CHECK(!popout(0, std::span(two).first(1))->maximized && !popout(0, {}));
}
TEST(the_picture_has_the_videos_shape) {
    const Monitor big[] = {{{0, 0, 100, 100}, 1}, right}, one[] = {left};
    CHECK(picture(false, 0, big) == Rect{2240, 160, 1920, 1080});
    const auto tall = *picture(true, 0, one);
    CHECK(std::abs(static_cast<double>(tall.width) / tall.height - 9.0 / 16) < 0.01 && tall.height < 1040);
    const Saved wide{{10, 20, 1600, 930}, false};
    CHECK(picture_again(wide, false) == wide && !picture_again(wide, true) && !picture_again({}, true));
}
TEST(knows_its_monitor) {
    const Monitor two[] = {left, right};
    CHECK(monitor_of({1800, 0, 800, 600}, two) == 1 && monitor_of({9000, 0, 800, 600}, two) == 0);
}
