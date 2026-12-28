// What the shell itself says, in English and Spanish. The page has its own words (src/lib/i18n).
#pragma once

namespace storm {
struct Words {
    const char *open, *check, *help, *notes, *logs, *licenses, *about, *quit, *hint, *hint_tray, *air, *air_all, *air_picture, *stay,
        *end_air, *close_picture, *up_to_date, *no_check, *no_check_why, *store, *downloading, *ready, *ready_why, *restart,
        *later, *lost, *lost_why, *signed_out, *signed_out_why, *saved, *no_view, *no_view_why, *get_view, *ok, *cancel,
        *about_why;
};
bool is_spanish();
const Words& words();
}
