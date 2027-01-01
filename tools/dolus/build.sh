#!/bin/sh
# Dolus 3를 WebAssembly로 빌드해 src/dolus에 둔다. emscripten(em++)과 Dolus 저장소가 필요하다.
#   tools/dolus/build.sh <Dolus 저장소 경로> <망 파일(cmp3-h256-best.nnue)>
set -e
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../../src/dolus"
em++ "$here/bridge.cpp" -I"$1/src" -std=c++17 -O3 -DNDEBUG -msimd128 \
  -sMODULARIZE -sEXPORT_ES6 -sENVIRONMENT=web,worker -sALLOW_MEMORY_GROWTH -sSTACK_SIZE=4MB -sINCOMING_MODULE_JS_API=locateFile,wasmBinary \
  -sEXPORTED_FUNCTIONS=_load,_go,_malloc -sEXPORTED_RUNTIME_METHODS=ccall,HEAPU8 \
  -o "$out/dolus.js"
cp "$2" "$out/cmp3-h256.nnue"
