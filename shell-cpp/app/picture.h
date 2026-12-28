// The small pictures beside the clock, unpacked by Windows itself.
#pragma once
#include <memory>
#include <string_view>
#include <windows.h>

namespace storm {
struct FreeIcon { void operator()(HICON i) const { DestroyIcon(i); } };
using Icon = std::unique_ptr<std::remove_pointer_t<HICON>, FreeIcon>;
/// A PNG as an icon of `size` pixels. Made smaller, each pixel is the average of what it covers: thin digits would lose lines
/// otherwise. None when it can't be read.
Icon icon_of(std::string_view png, UINT size);
}
