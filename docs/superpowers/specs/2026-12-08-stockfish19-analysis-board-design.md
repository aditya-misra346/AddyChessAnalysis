# Stockfish 19 Local Analysis Board — Design Document

**Date**: 2026-12-08  
**Project Path (Builder Call)**: `/Users/aditya/.gemini/antigravity/scratch/stockfish19-analysis-board`  
**Target Repository (Builder Call)**: `https://github.com/aditya-misra346/stockfish19-analysis-board` (Public, GPL-3.0)  
**Target Hosting**: Vercel (`adityamisra50-9645`, auto-deploying `main` from GitHub)

---

## 1. Intent & The Why

The user wants a **free, easy-to-use local chess analysis board** comparable to Chess.com's Analysis Board & Game Review, powered by **Stockfish 19** at strength and depth as close to native Stockfish 19 as possible (~3500–3600+ Elo), working seamlessly on both **macOS** and **Windows 11** without complicated installation, **deployed live to Vercel**, and hosted in a **dedicated GitHub repository** with automatic commits and deployments.

Running Stockfish 19 directly inside the browser via its built-in **multi-threaded WebAssembly SIMD (`wasm32-relaxed-simd` + `wasm32`)** target solves every constraint simultaneously:
- Zero terminal setup or OS-specific installers — works identically in Chrome, Edge, Brave, and Safari on macOS and Windows 11 (and installable as a PWA window).
- Runs **100% locally on the user's laptop CPU** — zero server compute cost on Vercel Hobby, zero rate limits, works offline after the first NNUE cache.
- Preserves **100% of Stockfish 19's exact search, triple-feature NNUE (`HalfKAv2_hm` + `FullThreats` + `PP_3Wide`), and `nn-1a298aa575a0.nnue` weights** (identical Elo at equal depth; ~3500–3600+ Elo at real-time laptop speeds).

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
1. **True Stockfish 19 Engine Strength**: Compile the actual Stockfish 19 C++17 source (`/Users/aditya/Downloads/Stockfish-sf_19/src/`) to multi-threaded WebAssembly SIMD (`wasm32-relaxed-simd` and `wasm32`) using the exact `nn-1a298aa575a0.nnue` network (`Version = 0x6A448AFA`).
2. **Chess.com-Style Analysis Board & Free Game Review**:
   - Interactive drag-and-drop / click-to-move chessboard with arrows, highlights, legal move dots, flip, promotion picker, themes, and optional sounds.
   - Animated vertical **Evaluation Bar** driven by Stockfish 19's calibrated cubic **WDL model** (`UCI_ShowWDL`) + W/D/L percentage readout.
   - **MultiPV lines (1–5, default 3)** in SAN with clickable PV exploration, hover preview, and top-move board arrows.
   - **Full Variation Tree** (mainline + nested sidelines, keyboard navigation, promote/delete branch).
   - **Local Game Review**: Paste PGN/FEN or drop `.pgn` → batch local analysis with progress & cancel → interactive Eval Graph → WDL-based move classifications (`Book`, `Brilliant !!`, `Great !`, `Best`, `Excellent`, `Good`, `Inaccuracy ?!`, `Mistake ?`, `Blunder ??`, `Miss`), **White/Black Accuracy %**, ECO opening detection, and **Retry Mistake** drill mode.
   - **Board Editor** (custom FEN setup) and **Play vs Engine from Here** (`UCI_LimitStrength` + `UCI_Elo` 1320–3190 or full strength).
3. **Laptop-Friendly Ergonomics**: Smart hardware presets (Balanced / Max Strength / Battery Saver), IndexedDB offline caching of the 94 MB NNUE file, and automatic search pause when the browser tab is hidden.
4. **Dedicated GitHub Repo + Auto-Commit + Vercel Auto-Deploy**: Clean GitHub repo, GitHub Actions CI + auto-commit workflow, local auto-commit helper script, and live Vercel production URL with verified COOP/COEP headers.

### Non-Goals
- No cloud/server-side chess engine compute (all engine execution happens client-side in the user's browser).
- No user accounts, databases, or multiplayer matchmaking.
- No Syzygy 7-man tablebase downloads (Stockfish 19 disables Syzygy on `wasm32`).
- No training of custom NNUE weights from scratch.

### Anti-Goals (What Would Make This a Failure)
- Falling back to a weak toy JS engine or an outdated Stockfish 16/17 package instead of compiled Stockfish 19.
- Shipping broken multi-threading because COOP/COEP headers are missing or third-party assets fail `require-corp`.
- Committing the 94 MB `nn-1a298aa575a0.nnue` file directly into Git (bloating history and risking GitHub's 100 MB rejection).
- Freezing the UI thread or leaking runaway Web Workers during rapid move clicking or tab close.
- Leaving out GPL-3.0 licensing attribution.

---

## 3. Constraints & Technical Reality

| Constraint | Concrete Impact on Design |
|---|---|
| **`nn-1a298aa575a0.nnue` is 98,511,183 bytes (~94.0 MiB)** | Must NOT be committed to Git. Downloaded and SHA-256-verified during `npm run prebuild` (`scripts/fetch-nnue.mjs`), split into 4 × ~24 MiB static chunks in `public/engine/nnue/nn-1a298aa575a0.part0..3` + `manifest.json` (gitignored), served same-origin from Vercel Edge CDN with immutable caching, reassembled in the browser with a download progress bar, and persisted in **IndexedDB** (`stockfish19-nnue-cache`). |
| **COOP / COEP for `SharedArrayBuffer` (`Threads > 1`)** | `next.config.ts` must emit `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on all routes, and `Cross-Origin-Resource-Policy: same-origin` on `/engine/*`. All fonts/icons/pieces must be self-hosted (no third-party CDN requests that lack CORP headers). |
| **Non-blocking UCI in Emscripten WASM Worker** | Stockfish's stock `UCIEngine::loop()` blocks on `std::getline(std::cin, cmd)`, which would starve JS `onmessage` inside a Web Worker. Solution: add a small `engine/wasm_entry.cpp` (and a thin `UCIEngine::execute_command(const std::string&)` hook) compiled with `-sMODULARIZE=1 -sEXPORT_ES6=1` exposing `sf_init()` and `sf_command(const char*)`. Because `engine.go()` runs on Emscripten pthreads, `sf_command("go ...")` returns immediately and `sf_command("stop")` interrupts search instantaneously. |
| **Browser SIMD Compatibility & `SharedArrayBuffer`** | Compile two multi-threaded WASM bundles from Stockfish 19: `stockfish19-relaxed` (`ARCH=wasm32-relaxed-simd`) and `stockfish19-simd` (`ARCH=wasm32`). Runtime JS feature detection via `WebAssembly.validate()` picks Relaxed SIMD when supported (Chrome/Edge/Brave/Safari 18+) and falls back to SIMD128. *(Builder Call)* Because Stockfish 19 unconditionally spawns pthreads (`src/thread.cpp`, `src/Makefile:891`), we **drop a separate non-pthread build** (avoiding invasive C++ patches/Asyncify overhead) and rely on our Vercel COOP/COEP headers — which enable `SharedArrayBuffer` on all modern macOS & Windows 11 desktop browsers — while displaying a clear diagnostic notice if `crossOriginIsolated` is blocked (e.g., an embedded WebView). |
| **Vercel Hobby Bandwidth (~100 GB/mo)** | *(Builder Call)* Target usage is personal / small-circle laptop analysis. Because the 94 MiB NNUE is cached persistently in IndexedDB after a browser's first visit, Vercel Hobby's 100 GB/month Fast Data Transfer comfortably covers ~1,000+ cold browser loads/month with zero extra infrastructure. If the site is ever shared widely in the future, `fetch-nnue.mjs` + `nnueCache.ts` can swap the chunk base URL to an egress-free host (e.g., Cloudflare R2) via one env var (`NEXT_PUBLIC_NNUE_BASE_URL`). |
| **Emscripten Toolchain** | `emcc` is not yet installed locally on this Mac. We will install it via `brew install emscripten` during implementation to compile and verify the WASM builds locally (and commit the small ~600 KB–1 MB compiled `.js`/`.wasm` artifacts to `public/engine/bin/` so Vercel builds stay fast and don't need Emscripten installed on Vercel's build image!). GitHub Actions will also include an Emscripten build job to rebuild & auto-commit `.wasm` if `engine/` C++ files change. |
| **Vercel Hobby Plan Limits** | Static files in `public/` have a generous per-file limit, and splitting the 94 MB NNUE into 4 × ~24 MiB chunks guarantees compatibility with all CDN/edge limits and enables parallel downloads + smooth progress reporting. No Serverless Functions are needed for analysis (zero function timeout / memory limits). |
| **GPL-3.0 License** | Preserve Stockfish's `Copying.txt` as `LICENSE`, include `AUTHORS`, and retain GPL-3.0 headers on engine source and project files. |

---

## 4. Approaches Considered

1. **Approach A — Next.js on Vercel + Compiled Stockfish 19 Multi-Threaded WASM (`wasm32-relaxed-simd` & `wasm32`)** *(Selected by user)*
   - Compiles Stockfish 19's C++17 source directly with Emscripten into multi-threaded WASM SIMD + Relaxed SIMD (plus single-thread fallback), runs 100% locally in the browser on macOS & Windows 11, fetches & chunks `nn-1a298aa575a0.nnue` at Vercel build time, caches it in IndexedDB, and deploys automatically via GitHub → Vercel.
   - *Why picked*: Zero-install cross-platform (macOS + Windows 11), free Vercel deployment, genuine Stockfish 19 architecture & NNUE weights (~3500–3600+ Elo).
2. **Approach B — Hybrid: Vercel Web App + Optional Local Native Companion Bridge**
   - Adds a local native Stockfish 19 WebSocket daemon for bare-metal speed + Syzygy.
   - *Trade-off*: Extra install/maintenance step; user preferred the pure zero-setup Approach A.
3. **Approach C — Next.js on Vercel + Prebuilt npm Stockfish (SF 16/17)**
   - Skips compiling Stockfish 19.
   - *Trade-off*: Older engine, ~50–100 Elo weaker, doesn't use the analyzed Stockfish 19 codebase.

---

## 5. System Architecture & Design Details

### 5.1 Repository Layout *(Builder Call)*

```text
stockfish19-analysis-board/
├── engine/
│   ├── src/                        # Stockfish 19 C++17 source (from Stockfish-sf_19/src)
│   ├── wasm_entry.cpp              # Non-blocking Emscripten UCI bridge (sf_init, sf_command)
│   └── build_wasm.sh               # Builds relaxed-simd, simd, and single-thread WASM bundles
├── scripts/
│   ├── fetch-nnue.mjs              # Prebuild: downloads nn-1a298aa575a0.nnue, verifies SHA-256, splits into 4 chunks
│   └── auto-commit.sh              # Local helper: stages, generates message, commits & pushes to main
├── public/
│   ├── engine/
│   │   ├── bin/                    # Committed compiled WASM/JS artifacts (~1-2 MB total)
│   │   ├── nnue/                   # Gitignored; populated by prebuild (4x ~24 MB chunks + manifest.json)
│   │   └── worker.js               # Dedicated Web Worker wrapping Emscripten module + IndexedDB NNUE cache
│   ├── pieces/                     # Self-hosted crisp SVG chess pieces (Neo / Classic)
│   └── manifest.webmanifest        # PWA manifest for macOS/Windows desktop install
├── src/
│   ├── app/
│   │   ├── layout.tsx              # Dark-first root layout, self-hosted fonts
│   │   ├── page.tsx                # Main Analysis Board page
│   │   └── globals.css             # Tailwind v4 styles & board themes
│   ├── components/
│   │   ├── AnalysisWorkspace.tsx   # Top-level state orchestrator (3-column responsive layout)
│   │   ├── EvalBar.tsx             # WDL-driven vertical eval bar + W/D/L% popover
│   │   ├── ChessBoardPanel.tsx     # Interactive board, SVG arrows, badges, promotion modal, sounds
│   │   ├── EngineLinesPanel.tsx    # Live depth/NPS/hashfull header + MultiPV SAN lines
│   │   ├── MoveTreePanel.tsx       # Branching variation tree + keyboard navigation controls
│   │   ├── EvalGraph.tsx           # Interactive SVG advantage graph across the game
│   │   ├── GameReviewPanel.tsx     # Batch review controls, Accuracy %, classification summary, Retry Mistake
│   │   ├── BoardEditorModal.tsx    # Custom FEN setup modal
│   │   ├── ImportExportModal.tsx   # Paste/drop PGN & FEN, export annotated PGN
│   │   ├── PlayEngineControls.tsx  # Play vs Engine from current position (UCI_Elo 1320–3190 or Max)
│   │   └── SettingsDrawer.tsx      # Hardware presets (Balanced/Max/Battery), Threads, Hash, MultiPV, themes
│   └── lib/
│       ├── engineClient.ts         # Main-thread async UCI client, search-ID fencing (drops stale info), tab visibility auto-pause
│       ├── nnueCache.ts            # Parallel chunk fetcher + SHA-256 check + IndexedDB persistence
│       ├── moveTree.ts             # Pure immutable variation tree + PGN/FEN import/export (backed by chess.js)
│       ├── gameReview.ts           # WDL expected-points loss classifier + CAPS-style Accuracy % calculator
│       ├── wdl.ts                  # Stockfish 19 cubic WDL helpers & eval bar mapping
│       ├── ecoBook.ts              # Lightweight bundled ECO opening dictionary (~3,000+ common lines)
│       └── sounds.ts               # Web Audio API synthesized/clean chess sound effects (zero external URLs)
├── .github/workflows/
│   ├── ci-and-wasm-sync.yml        # Lint, typecheck, test, build; rebuilds & auto-commits WASM if engine/ changes
│   └── upstream-sync.yml           # Weekly/manual workflow checking Stockfish 19 upstream updates
├── docs/superpowers/specs/         # Committed copy of this design doc
├── next.config.ts                  # COOP/COEP/CORP + immutable cache headers
├── vercel.json                     # Vercel build & header config
├── LICENSE                         # GPL-3.0 (Stockfish Copying.txt)
├── AUTHORS                         # Stockfish + project attribution
└── README.md                       # 5-line quickstart & architecture guide
```

### 5.2 Key Behavioral Mechanics

#### A. Engine Worker Protocol & Race-Condition Prevention (`engineClient.ts` + `worker.js`)
1. **Startup Sequence**:
   - Detects `crossOriginIsolated` (`SharedArrayBuffer`), WASM SIMD128, and WASM Relaxed SIMD via tiny `WebAssembly.validate()` bytecodes.
   - Selects variant: `relaxed-simd` (pthreads) → `simd` (pthreads). If `!crossOriginIsolated`, displays a clear banner explaining that a modern macOS/Windows desktop browser (Chrome, Edge, Brave, Firefox, Safari) with Cross-Origin Isolation is required.
   - Checks IndexedDB for cached `nn-1a298aa575a0.nnue` (verified by stored SHA-256 tag `1a298aa575a0`). On miss, fetches the 4 chunks in parallel with live `%` progress bar (`0–100%`), concatenates into a single `Uint8Array`, stores in IndexedDB, and transfers to the Worker.
   - Worker writes `/nn-1a298aa575a0.nnue` into Emscripten MEMFS, runs `sf_init()`, configures `EvalFile`, `UCI_ShowWDL = true`, `Threads`, `Hash`, `MultiPV`, and emits `ready`.
2. **Search-ID Fencing**:
   - Every new position search increments a monotonic `searchId`. When the user scrubs rapidly with arrow keys, the client sends `stop`, queues only the latest pending `position ...` + `go ...`, and drops any late `info` lines from prior `searchId`s after `bestmove` arrives.
   - `info` updates are throttled to ~25 Hz on the main thread so React renders stay smooth at 60 FPS.
3. **Thermal / Battery Protection**:
   - Default **Balanced Preset**: `Threads = clamp(hardwareConcurrency - 2, 1, 8)`, `Hash = 128 MB`, `MultiPV = 3`, auto-stop at `depth 24` (with 1-click "Go Deeper / Infinite" button).
   - **Max Strength Preset**: `Threads = hardwareConcurrency`, `Hash = 512 MB`, infinite depth.
   - **Battery Saver Preset**: `Threads = min(2, hardwareConcurrency)`, `Hash = 64 MB`, depth cap `18`.
   - `visibilitychange` listener automatically pauses live analysis when the browser tab is hidden and resumes when visible.

#### B. Move Classification & Accuracy % (`gameReview.ts`)
Uses Stockfish 19's native `UCI_ShowWDL` output `(W, D, L)` in permille (`W + D + L = 1000`):
- **Expected Points (EP)** for the side to move: `EP = (W + 0.5 * D) / 1000` (range `0.0 .. 1.0`).
- **Expected Points Loss (`ΔEP`)** for move `m`: `max(0, EP_before_best - EP_after_played)` (adjusted to mover's perspective).
- **Thresholds** *(Builder Call, tuned to mirror Chess.com feel)*:
  - **Book**: Position matches bundled ECO book within first 12 full moves.
  - **Best (`★`)**: Played move equals engine #1 PV move (or `ΔEP <= 0.005`).
  - **Brilliant (`!!`)**: Move is a piece sacrifice (net material drop that cannot be immediately recaptured without losing advantage), is Best/Excellent (`ΔEP <= 0.02`), position was not already completely winning (`EP_before < 0.90`), and post-move `EP_after >= 0.55`.
  - **Great (`!`)**: Best move where the second-best move (`MultiPV 2`) is significantly worse (`EP_best - EP_second >= 0.15`) and flips/saves the evaluation.
  - **Excellent**: `ΔEP <= 0.02`
  - **Good**: `ΔEP <= 0.05`
  - **Inaccuracy (`?!`)**: `ΔEP <= 0.10`
  - **Mistake (`?`)**: `ΔEP <= 0.20`
  - **Miss**: Failed to capitalize on an opponent's mistake/blunder (missed winning tactic where `EP_best >= 0.70` and `ΔEP >= 0.15`).
  - **Blunder (`??`)**: `ΔEP > 0.20` (or allows forced mate when not already getting mated).
- **Move Accuracy Formula** (standard Lichess/Chess.com exponential decay on Win% loss):
  - `moveAcc = clamp(103.1668 * exp(-0.04354 * (ΔEP * 100)) - 3.1669, 0, 100)`
  - Game Accuracy = volatility-weighted average of move accuracies per side (White & Black).

#### C. Dedicated GitHub Repo, Auto-Commit & Vercel Deployment *(Builder Calls)*
- **GitHub Repo**: Create `aditya-misra346/stockfish19-analysis-board` (public, GPL-3.0) via `gh repo create`.
- **Vercel Deployment**: Create Vercel project linked directly to `aditya-misra346/stockfish19-analysis-board` via Vercel MCP (`create_git_project` / `create_project`) so every push to `main` triggers an automatic Vercel production deployment and PRs get preview URLs.
- **Auto-Commit Mechanics**:
  1. **CI Auto-Commit (`.github/workflows/ci-and-wasm-sync.yml`)**: Whenever `engine/` changes are pushed, GitHub Actions installs Emscripten, rebuilds & smoke-tests (`uci`, `perft`, `eval`) the two WASM bundles, and **auto-commits** updated `public/engine/bin/*` back to `main` using `github-actions[bot]` with `[skip ci]` (while Vercel deploys `main`).
  2. **Upstream Stable Release Sync (`.github/workflows/upstream-sync.yml`)** *(Builder Call)*: Runs weekly (or manually) checking **official Stockfish stable release tags** (e.g., `sf_19.*` — *not* unstable `master` dev builds that break NNUE compatibility), validates the build & UCI smoke tests, and opens a ready-to-merge PR (rather than blind-pushing breaking upstream changes straight to `main`).
  3. **Local Auto-Commit Script (`scripts/auto-commit.sh`)**: Lightweight CLI script (with `--watch` mode) that runs typecheck/tests on local edits and automatically commits & pushes updates to `main` (immediately triggering a Vercel production deploy).

---

## 6. Decisions Made by User vs. Builder Calls

- **Decided by User**:
  - Reverse engineer & use Stockfish 19 for maximum Elo (~3500–3600+ Elo) via **Approach A** (Next.js on Vercel + compiled Stockfish 19 multi-threaded WASM `wasm32-relaxed-simd` & `wasm32`, fetching/chunking `nn-1a298aa575a0.nnue` at build time + IndexedDB cache).
  - Chess.com-style local analysis board GUI usable for free on macOS and Windows 11 without complexity.
  - Deploy live to Vercel and push to a dedicated GitHub repository with auto-committed updates.
- **Builder Calls (can be adjusted by user before approval)**:
  - Repo name & visibility: `aditya-misra346/stockfish19-analysis-board` (Public, GPL-3.0).
  - Local project directory: `/Users/aditya/.gemini/antigravity/scratch/stockfish19-analysis-board`.
  - Auto-commit implementation: GitHub Actions auto-commit for rebuilt WASM / upstream sync + local `scripts/auto-commit.sh` (with optional `--watch` mode) + automatic Vercel deploy on every push to `main`.
  - Frontend stack: Next.js 15/16 App Router + TypeScript + Tailwind CSS + `chess.js` + self-hosted SVG board/pieces + Web Audio sounds + PWA manifest.
  - Drop non-pthread WASM fallback (requires `crossOriginIsolated` / `SharedArrayBuffer`, supported on all modern macOS & Windows 11 browsers) to keep Stockfish 19's C++ core untouched and zero-overhead.
  - Serve the 4×24 MiB NNUE chunks from Vercel Edge CDN (`public/engine/nnue/`, gitignored, cached in IndexedDB) for personal/small-circle use, with `NEXT_PUBLIC_NNUE_BASE_URL` ready if ever moved to external storage for high public traffic.
  - Track official Stockfish stable release tags (via PR after passing WASM smoke tests) in `upstream-sync.yml`, while auto-committing `engine/` WASM rebuilds and local edits to `main`.

---

## 7. What Is Left to the Builder

- Exact Tailwind visual polish, SVG piece set artwork, responsive breakpoints, and animation timings.
- Exact Emscripten linker flags (`INITIAL_MEMORY`, `PTHREAD_POOL_SIZE`, `EXPORTED_FUNCTIONS`) tuned after first compile test.
- Exact ECO opening dictionary curation (compact JSON ~3,000 openings).
- Unit, integration, and live browser verification test suites.
