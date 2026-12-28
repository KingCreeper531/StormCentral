// Opening at login, by the entry the Electron app had.
#pragma once

namespace storm::login {
/// The Microsoft Store's version: Windows gives it its name, its place and its updates.
bool from_store();
/// The Store's version can't add itself.
bool is_supported();
/// What Windows does, also when somebody switched it off in Task Manager.
bool is_on();
bool set(bool on);
}
