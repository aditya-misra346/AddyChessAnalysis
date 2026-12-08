#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_DIR="${ROOT_DIR}/engine/src"
OUT_DIR="${ROOT_DIR}/public/engine/bin"
TMP_DIR="${ROOT_DIR}/engine/build_tmp"

if ! command -v em++ >/dev/null 2>&1; then
  if [ -f "/Users/aditya/.gemini/antigravity/scratch/emsdk/emsdk_env.sh" ]; then
    # shellcheck disable=SC1091
    EMSDK_QUIET=1 source "/Users/aditya/.gemini/antigravity/scratch/emsdk/emsdk_env.sh"
  elif [ -n "${EMSDK:-}" ] && [ -f "${EMSDK}/emsdk_env.sh" ]; then
    # shellcheck disable=SC1091
    EMSDK_QUIET=1 source "${EMSDK}/emsdk_env.sh"
  else
    echo "Error: em++ not found. Install/activate Emscripten first." >&2
    exit 1
  fi
fi

mkdir -p "${OUT_DIR}" "${TMP_DIR}"

SRCS=(
  "${SRC_DIR}/benchmark.cpp"
  "${SRC_DIR}/bitboard.cpp"
  "${SRC_DIR}/attacks.cpp"
  "${SRC_DIR}/evaluate.cpp"
  "${SRC_DIR}/misc.cpp"
  "${SRC_DIR}/movegen.cpp"
  "${SRC_DIR}/movepick.cpp"
  "${SRC_DIR}/position.cpp"
  "${SRC_DIR}/search.cpp"
  "${SRC_DIR}/thread.cpp"
  "${SRC_DIR}/timeman.cpp"
  "${SRC_DIR}/tt.cpp"
  "${SRC_DIR}/uci.cpp"
  "${SRC_DIR}/ucioption.cpp"
  "${SRC_DIR}/tune.cpp"
  "${SRC_DIR}/syzygy/tbprobe.cpp"
  "${SRC_DIR}/nnue/nnue_accumulator.cpp"
  "${SRC_DIR}/nnue/nnue_misc.cpp"
  "${SRC_DIR}/nnue/network.cpp"
  "${SRC_DIR}/nnue/features/half_ka_v2_hm.cpp"
  "${SRC_DIR}/nnue/features/full_threats.cpp"
  "${SRC_DIR}/nnue/features/pp_3wide.cpp"
  "${SRC_DIR}/engine.cpp"
  "${SRC_DIR}/score.cpp"
  "${SRC_DIR}/memory.cpp"
  "${ROOT_DIR}/engine/wasm_entry.cpp"
)

COMMON_CXXFLAGS=(
  -O3
  -std=c++17
  -fno-exceptions
  -pthread
  -msimd128
  -msse2
  -mssse3
  -msse4.1
  -DUSE_SSE2
  -DUSE_SSSE3
  -DUSE_SSE41
  -DUSE_POPCNT
  -DNNUE_EMBEDDING_OFF
  -DUSE_SLOPPY_ATOMICS
  -DNO_TABLEBASES
  -DNDEBUG
  -I"${SRC_DIR}"
)

COMMON_LDFLAGS=(
  -O3
  -pthread
  -sMODULARIZE=1
  -sEXPORT_ES6=1
  -sENVIRONMENT=web,worker,node
  -sINITIAL_MEMORY=256MB
  -sMAXIMUM_MEMORY=2048MB
  -sALLOW_MEMORY_GROWTH=1
  -sSTACK_SIZE=3MB
  -sPTHREAD_POOL_SIZE="Math.min(16, typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4)"
  -sEXPORTED_FUNCTIONS='["_sf_init","_sf_command"]'
  -sEXPORTED_RUNTIME_METHODS='["ccall","FS"]'
  -sFILESYSTEM=1
  -sEXIT_RUNTIME=0
)

build_variant() {
  local variant="$1"
  local extra_flag="${2:-}"
  local obj_dir="${TMP_DIR}/${variant}"
  mkdir -p "${obj_dir}"

  echo "[build_wasm] Compiling Stockfish 19 (${variant})..."
  local objs=()
  local pids=()
  local max_jobs
  max_jobs="$(sysctl -n hw.ncpu 2>/dev/null || nproc 2>/dev/null || echo 4)"

  for src in "${SRCS[@]}"; do
    local rel
    rel="$(echo "${src}" | sed "s|${ROOT_DIR}/engine/||" | tr '/' '_')"
    local obj="${obj_dir}/${rel%.cpp}.o"
    objs+=("${obj}")

    (
      if [ -n "${extra_flag}" ]; then
        em++ "${COMMON_CXXFLAGS[@]}" "${extra_flag}" -DARCH="wasm32-${variant}" -c "${src}" -o "${obj}"
      else
        em++ "${COMMON_CXXFLAGS[@]}" -DARCH="wasm32" -c "${src}" -o "${obj}"
      fi
    ) &
    pids+=($!)

    if [ "${#pids[@]}" -ge "${max_jobs}" ]; then
      wait "${pids[0]}"
      pids=("${pids[@]:1}")
    fi
  done

  for pid in "${pids[@]}"; do
    wait "${pid}"
  done

  echo "[build_wasm] Linking stockfish19-${variant}.js/.wasm..."
  if [ -n "${extra_flag}" ]; then
    em++ "${objs[@]}" "${COMMON_LDFLAGS[@]}" "${extra_flag}" -o "${OUT_DIR}/stockfish19-${variant}.js"
  else
    em++ "${objs[@]}" "${COMMON_LDFLAGS[@]}" -o "${OUT_DIR}/stockfish19-${variant}.js"
  fi
}

build_variant "simd" ""
build_variant "relaxed" "-mrelaxed-simd"

rm -rf "${TMP_DIR}"
ls -lh "${OUT_DIR}"
echo "[build_wasm] Done!"
