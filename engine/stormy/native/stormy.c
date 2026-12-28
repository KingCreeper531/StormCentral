#define _GNU_SOURCE
#include "stormy.h"
#include <stdlib.h>

/** All that a 32-bit address and a fixed offset can reach. */
#define REACH (2ull * 4294967296ull)
/** The most a program may use, as in wasm.ts. */
#define MOST 2147483648ull

#ifdef _WIN32
#include <windows.h>
static void *reserve(void) { return VirtualAlloc(NULL, REACH, MEM_RESERVE, PAGE_NOACCESS); }
static int commit(void *at, size_t n) { return VirtualAlloc(at, n, MEM_COMMIT, PAGE_READWRITE) != NULL; }
static void release(void *at) { VirtualFree(at, 0, MEM_RELEASE); }
#else
#include <sys/mman.h>
#ifndef MAP_NORESERVE
#define MAP_NORESERVE 0
#endif
static void *reserve(void) {
  void *p = mmap(NULL, REACH, PROT_NONE, MAP_PRIVATE | MAP_ANONYMOUS | MAP_NORESERVE, -1, 0);
  return p == MAP_FAILED ? NULL : p;
}
static int commit(void *at, size_t n) { return mprotect(at, n, PROT_READ | PROT_WRITE) == 0; }
static void release(void *at) { munmap(at, REACH); }
#endif

int st_grow(st_vm *vm, uint64_t bytes) {
  uint64_t want = (bytes + ST_PAGE - 1) & ~(uint64_t)(ST_PAGE - 1);
  if (want <= vm->size) return 1;
  if (want >= MOST || !commit(vm->mem + vm->size, (size_t)(want - vm->size))) return 0;
  vm->size = (uint32_t)want;
  return 1;
}

st_vm *st_open(const st_program *p) {
  st_vm *vm = calloc(1, p->bytes);
  if (!vm) return NULL;
  vm->mem = reserve();
  if (!vm->mem || !st_grow(vm, (uint64_t)p->top + ST_PAD)) {
    st_close(vm);
    return NULL;
  }
  vm->top = p->top;
  p->reset(vm);
  if (p->init) p->init(vm);
  return vm;
}

void st_close(st_vm *vm) {
  if (!vm) return;
  if (vm->mem) release(vm->mem);
  free(vm);
}

uint32_t st_alloc(st_vm *vm, uint32_t bytes) {
  uint32_t at = vm->top;
  if (!st_grow(vm, (uint64_t)at + bytes + ST_PAD)) st_stop(vm, -2);
  vm->top = (at + bytes + 15) & ~15u;
  memset(vm->mem + at, 0, bytes);
  return at;
}

_Noreturn void st_stop(st_vm *vm, int32_t code) {
  vm->oops = code;
  if (!vm->back) abort();
  longjmp(*vm->back, 1);
}
