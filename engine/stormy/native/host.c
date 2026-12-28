/* For tests and measuring: lets Node run a native program in place of a WebAssembly one (../native.ts). */
#define NAPI_VERSION 8
#include "stormy.h"
#include <dlfcn.h>
#include <node_api.h>
#include <stdlib.h>

#define OK(x) do { if ((x) != napi_ok) { napi_throw_error(env, NULL, "host.c: " #x); return NULL; } } while (0)

static void closed(napi_env env, void *vm, void *hint) { (void)env, (void)hint; st_close(vm); }

static napi_value memory(napi_env env, napi_callback_info info) {
  st_vm *vm; napi_value out; size_t n = 0;
  OK(napi_get_cb_info(env, info, &n, NULL, NULL, (void **)&vm));
  OK(napi_create_external_arraybuffer(env, vm->mem, vm->size, NULL, NULL, &out));
  return out;
}
/* A copy of what a program keeps outside its memory. */
static napi_value state(napi_env env, napi_callback_info info) {
  napi_value a, out; size_t n = 1; const st_program *p; st_vm *vm; void *to;
  OK(napi_get_cb_info(env, info, &n, &a, NULL, (void **)&p));
  OK(napi_get_value_external(env, a, (void **)&vm));
  OK(napi_create_arraybuffer(env, p->bytes - sizeof(st_vm), &to, &out));
  if (p->bytes > sizeof(st_vm)) memcpy(to, (uint8_t *)vm + sizeof(st_vm), p->bytes - sizeof(st_vm));
  return out;
}
static napi_value grow(napi_env env, napi_callback_info info) {
  st_vm *vm; napi_value a; size_t n = 1; double bytes;
  OK(napi_get_cb_info(env, info, &n, &a, NULL, (void **)&vm));
  OK(napi_get_value_double(env, a, &bytes));
  if (!st_grow(vm, (uint64_t)bytes)) napi_throw_range_error(env, NULL, "no memory");
  return NULL;
}
#define NUMBER(name) \
  static napi_value get_##name(napi_env env, napi_callback_info info) { st_vm *vm; napi_value out; size_t n = 0; OK(napi_get_cb_info(env, info, &n, NULL, NULL, (void **)&vm)); OK(napi_create_double(env, (double)vm->name, &out)); return out; } \
  static napi_value set_##name(napi_env env, napi_callback_info info) { st_vm *vm; napi_value a; size_t n = 1; double x; OK(napi_get_cb_info(env, info, &n, &a, NULL, (void **)&vm)); OK(napi_get_value_double(env, a, &x)); vm->name = (__typeof__(vm->name))(int64_t)x; return NULL; }
NUMBER(top)
NUMBER(oops)
NUMBER(size)

/* call(external vm, which function, inputs, results): whether it stopped. */
static napi_value call(napi_env env, napi_callback_info info) {
  napi_value a[4], out; size_t n = 4; const st_program *p; st_vm *vm; int32_t k; double *in, *back;
  OK(napi_get_cb_info(env, info, &n, a, NULL, (void **)&p));
  OK(napi_get_value_external(env, a[0], (void **)&vm));
  OK(napi_get_value_int32(env, a[1], &k));
  OK(napi_get_typedarray_info(env, a[2], NULL, NULL, (void **)&in, NULL, NULL));
  OK(napi_get_typedarray_info(env, a[3], NULL, NULL, (void **)&back, NULL, NULL));
  int stopped = 0;
  if (k < 0) p->reset(vm); else stopped = p->fns[k].call(vm, in, back);
  OK(napi_get_boolean(env, stopped, &out));
  return out;
}

/* math(which, x, y): the same functions the programs use, for a comparison with JavaScript. */
static napi_value math(napi_env env, napi_callback_info info) {
  napi_value a[3], out; size_t n = 3; int32_t k; double x, y;
  OK(napi_get_cb_info(env, info, &n, a, NULL, NULL));
  OK(napi_get_value_int32(env, a[0], &k));
  OK(napi_get_value_double(env, a[1], &x));
  OK(napi_get_value_double(env, a[2], &y));
  OK(napi_create_double(env, k == 0 ? cr_sin(x) : k == 1 ? cr_cos(x) : k == 2 ? cr_asin(x) : k == 3 ? cr_exp(x) : cr_atan2(x, y), &out));
  return out;
}

/* open(library, symbol): { vm, call, memory, grow, top, setTop, ..., names } */
static napi_value open(napi_env env, napi_callback_info info) {
  napi_value a[2], out, x; size_t n = 2, len; char path[4096], name[256];
  OK(napi_get_cb_info(env, info, &n, a, NULL, NULL));
  OK(napi_get_value_string_utf8(env, a[0], path, sizeof path, &len));
  OK(napi_get_value_string_utf8(env, a[1], name, sizeof name, &len));
  void *lib = dlopen(path, RTLD_NOW | RTLD_LOCAL);
  const st_program *p = lib ? dlsym(lib, name) : NULL;
  if (!p) { napi_throw_error(env, NULL, dlerror()); return NULL; }
  st_vm *vm = st_open(p);
  if (!vm) { napi_throw_range_error(env, NULL, "no memory"); return NULL; }
  OK(napi_create_object(env, &out));
  OK(napi_create_external(env, vm, closed, NULL, &x));
  OK(napi_set_named_property(env, out, "vm", x));
#define PUT(js, f, data) OK(napi_create_function(env, js, NAPI_AUTO_LENGTH, f, (void *)(data), &x)); OK(napi_set_named_property(env, out, js, x));
  PUT("call", call, p) PUT("state", state, p) PUT("memory", memory, vm) PUT("grow", grow, vm) PUT("size", get_size, vm)
  PUT("top", get_top, vm) PUT("setTop", set_top, vm) PUT("oops", get_oops, vm) PUT("setOops", set_oops, vm)
  napi_value names, fn;
  OK(napi_create_array(env, &names));
  for (int i = 0; i < p->count; i++) {
    OK(napi_create_object(env, &fn));
    OK(napi_create_string_utf8(env, p->fns[i].name, NAPI_AUTO_LENGTH, &x));
    OK(napi_set_named_property(env, fn, "name", x));
    OK(napi_create_int32(env, p->fns[i].rets, &x));
    OK(napi_set_named_property(env, fn, "rets", x));
    OK(napi_set_element(env, names, (uint32_t)i, fn));
  }
  OK(napi_set_named_property(env, out, "fns", names));
  return out;
}

NAPI_MODULE_INIT() {
  napi_value f;
  if (napi_create_function(env, "open", NAPI_AUTO_LENGTH, open, NULL, &f) == napi_ok) napi_set_named_property(env, exports, "open", f);
  if (napi_create_function(env, "math", NAPI_AUTO_LENGTH, math, NULL, &f) == napi_ok) napi_set_named_property(env, exports, "math", f);
  return exports;
}
