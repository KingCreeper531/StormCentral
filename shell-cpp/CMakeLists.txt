# The desktop app for Windows, with the system's own web view. `node shell-cpp/build.mjs` runs this; elsewhere than on Windows
# it makes only the tests of what has no window.
cmake_minimum_required(VERSION 3.24)
project(StormCentral LANGUAGES C CXX)

set(STORM_KIND ship CACHE STRING "ship, probe (a test may start the web view with switches of its own) or tests (it may look into the app)")
set(STORM_VERSION 0.0.0-dev CACHE STRING "")
set(STORM_REPO KingCreeper531/StormCentral CACHE STRING "Whose releases it's updated from")
set(STORM_URL https://app.stormcentralwx.com CACHE STRING "The address it opens")
set(STORM_BACKUP_URL "" CACHE STRING "")
set(STORM_WATCH "" CACHE FILEPATH "The watcher's script (scripts/build-watcher.mjs)")
set(STORM_LICENSES "" CACHE FILEPATH "The licences of what's in it (build.mjs)")
set(STORM_APP "" CACHE FILEPATH "Another program for the installer to bring than the one that's built here")

set(CMAKE_CXX_STANDARD 23)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(MSVC)
  # The C runtime goes into the program: a fresh Windows doesn't have it.
  set(CMAKE_MSVC_RUNTIME_LIBRARY MultiThreaded)
  set(CMAKE_INTERPROCEDURAL_OPTIMIZATION ON)
  # For everything in it, also what others wrote.
  add_compile_options(/guard:cf /GS /Gy /MP /utf-8)
  # A stack as the watcher's engine needs it; libraries of Windows from Windows' own folder only.
  add_link_options(/guard:cf /CETCOMPAT /DYNAMICBASE /HIGHENTROPYVA /NXCOMPAT /STACK:4194304 /DEPENDENTLOADFLAG:0x800 /INCREMENTAL:NO /OPT:REF /OPT:ICF)
endif()

# ─── What others wrote: deps.json has each one's version and sum ───
include(FetchContent)
file(READ deps.json DEPS)
set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS deps.json)
foreach(name ada json quickjs snappy leveldb webview2)
  string(JSON url GET "${DEPS}" ${name} url)
  string(JSON sum GET "${DEPS}" ${name} sha256)
  # An empty place to look for its own CMakeLists.txt: the sources that are needed are named here.
  FetchContent_Declare(${name} URL ${url} URL_HASH SHA256=${sum} DOWNLOAD_NAME ${name}-${sum}.archive SOURCE_SUBDIR none)
  FetchContent_MakeAvailable(${name})
endforeach()

add_library(ada STATIC ${ada_SOURCE_DIR}/src/ada.cpp)
target_include_directories(ada SYSTEM PUBLIC ${ada_SOURCE_DIR}/include PRIVATE ${ada_SOURCE_DIR}/src)

add_library(json INTERFACE)
target_include_directories(json SYSTEM INTERFACE ${json_SOURCE_DIR}/single_include)

add_library(quickjs STATIC ${quickjs_SOURCE_DIR}/quickjs.c ${quickjs_SOURCE_DIR}/libregexp.c ${quickjs_SOURCE_DIR}/libunicode.c ${quickjs_SOURCE_DIR}/dtoa.c)
target_include_directories(quickjs SYSTEM PUBLIC ${quickjs_SOURCE_DIR})
set_target_properties(quickjs PROPERTIES C_STANDARD 11)

foreach(option SNAPPY_BUILD_TESTS SNAPPY_BUILD_BENCHMARKS SNAPPY_INSTALL LEVELDB_BUILD_TESTS LEVELDB_BUILD_BENCHMARKS LEVELDB_INSTALL)
  set(${option} OFF CACHE INTERNAL "")
endforeach()
set(HAVE_SNAPPY ON CACHE INTERNAL "")
add_subdirectory(${snappy_SOURCE_DIR} ${snappy_BINARY_DIR} EXCLUDE_FROM_ALL)
add_subdirectory(${leveldb_SOURCE_DIR} ${leveldb_BINARY_DIR} EXCLUDE_FROM_ALL)
target_include_directories(leveldb SYSTEM INTERFACE ${leveldb_SOURCE_DIR} ${leveldb_SOURCE_DIR}/include)

if(MSVC)
  target_compile_options(quickjs PRIVATE /experimental:c11atomics)
  foreach(name ada quickjs snappy leveldb)
    target_compile_options(${name} PRIVATE /W0)
    target_compile_definitions(${name} PRIVATE NDEBUG)
  endforeach()
endif()

# ─── Ours ───
add_library(ours INTERFACE)
if(MSVC)
  target_compile_options(ours INTERFACE /W4 /WX /sdl /permissive- /EHsc /external:anglebrackets /external:W0)
else()
  target_compile_options(ours INTERFACE -Wall -Wextra -Werror)
endif()
target_compile_definitions(ours INTERFACE UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX _WIN32_WINNT=0x0A00 WINVER=0x0A00)

# Text files that the other shell has as well.
set(SHARED ${CMAKE_CURRENT_SOURCE_DIR}/../shell/core/src)
foreach(text bridge.js pane.js icon.svg)
  string(MAKE_C_IDENTIFIER ${text} id)
  string(REGEX REPLACE "_.*" "" id ${id})
  string(TOUPPER ${id} id)
  file(READ ${SHARED}/${text} ${id})
  set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS ${SHARED}/${text})
endforeach()
configure_file(core/texts.h.in generated/texts.h @ONLY)

add_library(core STATIC core/address.cpp core/base64.cpp core/bridge.cpp core/files.cpp core/moving.cpp core/pages.cpp core/places.cpp core/releases.cpp core/settings.cpp core/swap.cpp core/told.cpp core/tray.cpp core/utf8.cpp)
target_include_directories(core PUBLIC core PRIVATE ${CMAKE_CURRENT_BINARY_DIR}/generated)
target_link_libraries(core PUBLIC ours json PRIVATE ada leveldb $<IF:$<BOOL:${WIN32}>,winsqlite3,sqlite3>)

add_library(watch STATIC watch/engine.cpp watch/watcher.cpp)
target_include_directories(watch PUBLIC watch)
target_link_libraries(watch PUBLIC core PRIVATE quickjs)

add_executable(storm-tests EXCLUDE_FROM_ALL tests/main.cpp tests/address_test.cpp tests/bridge_test.cpp tests/moving_test.cpp tests/places_test.cpp tests/releases_test.cpp tests/small_test.cpp tests/watch_test.cpp)
target_link_libraries(storm-tests PRIVATE core watch leveldb $<IF:$<BOOL:${WIN32}>,winsqlite3,sqlite3>)
target_compile_definitions(storm-tests PRIVATE STORM_WATCH_JS="${STORM_WATCH}")

if(WIN32)
  include(windows.cmake)
endif()
