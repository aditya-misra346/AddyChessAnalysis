# Stockfish 19 Local Analysis Board Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build and deploy a free, Chess.com-style local chess analysis web application powered by compiled Stockfish 19 multi-threaded WebAssembly (`wasm32-relaxed-simd` + `wasm32`) and `nn-1a298aa575a0.nnue`, pushed to `aditya-misra346/stockfish19-analysis-board` with auto-commit CI and auto-deployed live on Vercel.

**Architecture:** Stockfish 19's C++17 source is compiled via Emscripten with a minimal non-blocking UCI bridge (`engine/wasm_entry.cpp`) into two pthread+SIMD WASM bundles committed to `public/engine/bin/`. At build time, `scripts/fetch-nnue.mjs` fetches, SHA-256-verifies, and splits `nn-1a298aa575a0.nnue` (~94 MiB, gitignored) into 4 × ~24 MiB chunks served from Vercel Edge CDN and cached permanently in browser IndexedDB. A Next.js App Router frontend with COOP/COEP headers runs the engine inside a Web Worker with search-ID fencing, driving a Chess.com-style 3-column Analysis Board and local WDL Game Review.

**Tech Stack:** Stockfish 19 C++17, Emscripten (`emcc`), Next.js (App Router), React 19, TypeScript, Tailwind CSS, `chess.js`, Vitest, GitHub Actions, Vercel.

**Spec:** [design.md](file:///Users/aditya/.gemini/antigravity/brain/d0eafbe4-3f22-4089-a993-1564315bbf2f/design.md) (copied to `docs/superpowers/specs/2026-12-08-stockfish19-analysis-board-design.md` in Task 1).

## Global Constraints

- **Project path:** `/Users/aditya/.gemini/antigravity/scratch/stockfish19-analysis-board`
- **GitHub repository:** `aditya-misra346/stockfish19-analysis-board` (Public, GPL-3.0)
- **Vercel account / team:** `adityamisra50-9645` / `team_VUEMGxVJvTRwV6YO868lryEB` (Hobby plan, linked to GitHub `main`)
- **Stockfish source:** `/Users/aditya/Downloads/Stockfish-sf_19/src/` (Version `Stockfish 19`, default net `nn-1a298aa575a0.nnue`, `Version = 0x6A448AFA`)
- **NNUE rule:** Never commit `nn-1a298aa575a0.nnue` (98,511,183 B) or its chunks to Git; fetch & chunk in `prebuild` (`public/engine/nnue/` gitignored), verify SHA-256 prefix `1a298aa575a0`, cache in IndexedDB (`stockfish19-nnue-cache`).
- **Headers:** Emit `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` on all routes; `Cross-Origin-Resource-Policy: same-origin` and `Cache-Control: public, max-age=31536000, immutable` on `/engine/*`. All fonts, pieces, and sounds must be self-hosted (zero external un-CORP'd assets).
- **License:** Include `LICENSE` (`Copying.txt` GPL-3.0) and `AUTHORS`.

## Review Focus

1. **Rapid move scrubbing / stale UCI `info` race:** Rapidly advancing 10 plies must cancel prior searches and drop late `info` messages from superseded `searchId`s (tested in Task 4).
2. **Special moves in UCI-to-SAN and PGN import:** Promotions (`e7e8q`), castling (`e1g1`), en passant, and nested PGN variations must convert cleanly without throwing (tested in Task 3).
3. **Forced mate scores in WDL / Game Review:** Transitions involving `mate N` / `mate -N` must never yield `NaN` in Expected Points, Accuracy %, or Eval Bar height (tested in Task 3).
4. **Corrupted or truncated NNUE chunks:** SHA-256 mismatch or partial chunk length must reject cleanly without poisoning IndexedDB (tested in Task 4).
5. **Cross-Origin Isolation & zero external asset blocks:** Production routes must serve exact COOP/COEP headers and achieve `window.crossOriginIsolated === true` in a live browser (verified in Tasks 1 and 8).

---

### Task 1: Project Scaffolding, GPL-3.0 Files, COOP/COEP Config & NNUE Prebuild Chunker

**Files:**
- Create: `/Users/aditya/.gemini/antigravity/scratch/stockfish19-analysis-board/package.json`
- Create: `tsconfig.json`, `vitest.config.ts`, `next.config.ts`, `vercel.json`, `.gitignore`
- Create: `LICENSE`, `AUTHORS`, `docs/superpowers/specs/2026-12-08-stockfish19-analysis-board-design.md`, `docs/superpowers/plans/2026-12-08-stockfish19-analysis-board.md`
- Create: `scripts/fetch-nnue.mjs`
- Test: `tests/fetch-nnue.test.ts`

**Interfaces:**
- Consumes: `/Users/aditya/Downloads/Stockfish-sf_19/{Copying.txt,AUTHORS}`
- Produces:
  - `public/engine/nnue/manifest.json` shape: `{ fileName: "nn-1a298aa575a0.nnue", sha256: string, totalBytes: number, chunkCount: 4, chunks: Array<{ name: string, bytes: number, sha256: string }> }`
  - `scripts/fetch-nnue.mjs` exports `splitBufferToChunks(buf: Uint8Array, chunkCount: number, outDir: string, fileName: string): Promise<NnueManifest>` and `verifyNnueHash(buf: Uint8Array, expectedPrefix: string): string`
  - `next.config.ts` exports headers for COOP/COEP/CORP + immutable `/engine/:path*`

- [ ] **Step 1: Initialize Next.js + TypeScript + Tailwind + Vitest project and copy GPL-3.0/spec docs**
  Create `/Users/aditya/.gemini/antigravity/scratch/stockfish19-analysis-board`, initialize `git init -b main`, install `next`, `react`, `react-dom`, `chess.js`, `lucide-react`, and devDeps `typescript`, `tailwindcss`, `@tailwindcss/postcss`, `vitest`, `@testing-library/react`, `jsdom`, `@types/node`, `@types/react`. Copy `Copying.txt` → `LICENSE`, `AUTHORS` → `AUTHORS`, and spec/plan into `docs/superpowers/`. Add `public/engine/nnue/` and `.nnue` cache to `.gitignore`.

- [ ] **Step 2: Write failing tests for `scripts/fetch-nnue.mjs` and `next.config.ts` headers in `tests/fetch-nnue.test.ts`**
  ```ts
  import { describe, it, expect } from "vitest";
  import { mkdtempSync, readFileSync } from "node:fs";
  import { tmpdir } from "node:os";
  import { join } from "node:path";
  import { splitBufferToChunks, verifyNnueHash } from "../scripts/fetch-nnue.mjs";
  import nextConfig from "../next.config";

  describe("fetch-nnue", () => {
    it("splits buffer into 4 chunks and produces verifiable manifest", async () => {
      const dir = mkdtempSync(join(tmpdir(), "nnue-test-"));
      const sample = new Uint8Array(1025).map((_, i) => i % 251);
      const manifest = await splitBufferToChunks(sample, 4, dir, "nn-test.nnue");
      expect(manifest.chunkCount).toBe(4);
      expect(manifest.totalBytes).toBe(1025);
      const reassembled = Buffer.concat(manifest.chunks.map((c) => readFileSync(join(dir, c.name))));
      expect(reassembled.equals(Buffer.from(sample))).toBe(true);
    });

    it("throws on SHA-256 prefix mismatch", () => {
      expect(() => verifyNnueHash(new Uint8Array([1, 2, 3]), "1a298aa575a0")).toThrow(/SHA-256/);
    });
  });

  describe("COOP/COEP headers", () => {
    it("configures same-origin COOP and require-corp COEP globally", async () => {
      const rules = await nextConfig.headers!();
      const global = rules.find((r) => r.source === "/(.*)");
      expect(global?.headers).toContainEqual({ key: "Cross-Origin-Opener-Policy", value: "same-origin" });
      expect(global?.headers).toContainEqual({ key: "Cross-Origin-Embedder-Policy", value: "require-corp" });
    });
  });
  ```

- [ ] **Step 3: Run test to verify it fails**
  Run: `npx vitest run tests/fetch-nnue.test.ts`
  Expected: FAIL (`scripts/fetch-nnue.mjs` not found).

- [ ] **Step 4: Implement `next.config.ts`, `vercel.json`, and `scripts/fetch-nnue.mjs`**
  - `next.config.ts`: `headers()` returning COOP/COEP on `/(.*)` and `Cross-Origin-Resource-Policy: same-origin` + `Cache-Control: public, max-age=31536000, immutable` on `/engine/:path*`.
  - `vercel.json`: matching headers + `buildCommand: "npm run build"`.
  - `scripts/fetch-nnue.mjs`: downloads `nn-1a298aa575a0.nnue` from `https://data.stockfishchess.org/nn/nn-1a298aa575a0.nnue` (fallback `https://media.githubusercontent.com/media/official-stockfish/networks/master/nn-1a298aa575a0.nnue`), verifies SHA-256 prefix `1a298aa575a0`, splits into 4 equal-ish chunks `nn-1a298aa575a0.part0..3` + `manifest.json`, and short-circuits if existing chunks match `manifest.json`. Wire `"prebuild": "node scripts/fetch-nnue.mjs"` in `package.json`.

- [ ] **Step 5: Run tests and test live `fetch-nnue.mjs` download**
  Run: `npx vitest run tests/fetch-nnue.test.ts && node scripts/fetch-nnue.mjs`
  Expected: Tests PASS; `public/engine/nnue/manifest.json` created with `totalBytes: 98511183` and 4 chunks (`~24.6 MiB` each); `git status` shows `public/engine/nnue/` ignored.

- [ ] **Step 6: Commit**
  `git add -A && git commit -m "chore: scaffold Next.js app, GPL-3.0 files, COOP/COEP headers, and NNUE chunker"`

---

### Task 2: Stockfish 19 WASM Bridge & Emscripten Compilation (`relaxed-simd` & `simd`)

**Files:**
- Create: `engine/src/**` (copied from `/Users/aditya/Downloads/Stockfish-sf_19/src/`)
- Modify: `engine/src/uci.h`, `engine/src/uci.cpp` (expose `void process_command(const std::string& cmd)` factoring the body of `UCIEngine::loop()` so native `loop()` calls it unchanged)
- Create: `engine/wasm_entry.cpp`
- Create: `engine/build_wasm.sh`
- Create (compiled outputs): `public/engine/bin/stockfish19-relaxed.{js,wasm}`, `public/engine/bin/stockfish19-simd.{js,wasm}`
- Test: `tests/wasm-smoke.mjs`

**Interfaces:**
- Consumes: `public/engine/nnue/` (from Task 1 for Node smoke test)
- Produces:
  - ES module factory `Stockfish19Relaxed(moduleOverrides)` and `Stockfish19Simd(moduleOverrides)` in `public/engine/bin/`
  - Exported C API: `_sf_init()`, `_sf_command(char* cmd)` (callable via `Module.ccall("sf_command", null, ["string"], [cmd])`) and `Module.FS` for writing `/nn-1a298aa575a0.nnue`

- [ ] **Step 1: Ensure Emscripten (`emcc`) is installed**
  Run: `which emcc || brew install emscripten`
  Expected: `emcc --version` outputs Emscripten 3.1+ or 4.x.

- [ ] **Step 2: Copy Stockfish 19 source and write failing smoke test `tests/wasm-smoke.mjs`**
  Copy `/Users/aditya/Downloads/Stockfish-sf_19/src/` to `engine/src/`. Write `tests/wasm-smoke.mjs` that loads `public/engine/bin/stockfish19-simd.js` in Node.js, writes the reassembled `nn-1a298aa575a0.nnue` into `FS.writeFile("/nn-1a298aa575a0.nnue", buf)`, runs `sf_init()`, sends `uci`, `setoption name EvalFile value /nn-1a298aa575a0.nnue`, `setoption name UCI_ShowWDL value true`, `setoption name Threads value 2`, `isready`, `position startpos`, `go perft 4` (asserts `Nodes searched: 197281`), `eval` (asserts `Final evaluation`), and `go depth 10` (asserts `wdl ` and `bestmove `), then `quit`.

- [ ] **Step 3: Run smoke test to verify it fails**
  Run: `node tests/wasm-smoke.mjs`
  Expected: FAIL (`stockfish19-simd.js` does not exist).

- [ ] **Step 4: Add `UCIEngine::process_command`, `engine/wasm_entry.cpp`, and `engine/build_wasm.sh`**
  - In `engine/src/uci.h` & `uci.cpp`: extract single-command dispatch inside `UCIEngine::loop()` into `bool UCIEngine::process_command(const std::string& cmd)` (returns `false` on `quit`).
  - `engine/wasm_entry.cpp`: initializes `Attacks::init()`, `Position::init()`, `UCIEngine`, `Tune::init()` inside `extern "C" EMSCRIPTEN_KEEPALIVE void sf_init()` and dispatches commands inside `extern "C" EMSCRIPTEN_KEEPALIVE void sf_command(const char* cmd)` (flushing `std::cout`).
  - `engine/build_wasm.sh`: compiles all Stockfish 19 `.cpp` files (excluding `main.cpp` and `universal/*.cpp`) + `wasm_entry.cpp` with `em++ -O3 -std=c++17 -fno-exceptions -pthread -msimd128 -DUSE_POPCNT -DNNUE_EMBEDDING_OFF -DUSE_SLOPPY_ATOMICS -DNO_TABLEBASES -DNDEBUG -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node -sINITIAL_MEMORY=192MB -sMAXIMUM_MEMORY=2048MB -sALLOW_MEMORY_GROWTH=1 -sSTACK_SIZE=3MB -sPTHREAD_POOL_SIZE=4 -sEXPORTED_FUNCTIONS='["_sf_init","_sf_command"]' -sEXPORTED_RUNTIME_METHODS='["ccall","FS"]'` twice: once with `-mrelaxed-simd` → `stockfish19-relaxed.js/.wasm` and once without → `stockfish19-simd.js/.wasm`.

- [ ] **Step 5: Build both WASM variants and run `tests/wasm-smoke.mjs` against both**
  Run: `bash engine/build_wasm.sh && node tests/wasm-smoke.mjs simd && node tests/wasm-smoke.mjs relaxed`
  Expected: Both bundles build cleanly (<2 MB each), `Nodes searched: 197281`, `Final evaluation` printed, `wdl` + `bestmove` returned with `Threads = 2`, clean exit.

- [ ] **Step 6: Commit**
  `git add engine/ public/engine/bin/ tests/wasm-smoke.mjs && git commit -m "feat(engine): compile Stockfish 19 wasm32-relaxed-simd and wasm32-simd with non-blocking UCI bridge"`

---

### Task 3: Pure Domain Logic — Variation Move Tree, WDL Math, ECO Book & Game Review Engine

**Files:**
- Create: `src/lib/wdl.ts`
- Create: `src/lib/ecoBook.ts`
- Create: `src/lib/moveTree.ts`
- Create: `src/lib/gameReview.ts`
- Test: `tests/domain.test.ts`

**Interfaces:**
- Consumes: `chess.js`
- Produces:
  - `wdl.ts`: `evalScoreToWinProb(score: EvalScore, material: number): number`, `formatEvalScore(score: EvalScore): string`, `evalBarPercentWhite(score: EvalScore, wdl?: [number, number, number], turn?: "w" | "b"): number`
  - `ecoBook.ts`: `lookupOpening(fen: string): { eco: string; name: string } | null`
  - `moveTree.ts`: types `MoveNode`, `MoveTree`, `EvalScore`, `Classification`; functions `createTree(initialFen?: string)`, `addMove(tree, uciOrSan)`, `goToNode(tree, id)`, `stepBack(tree)`, `stepForward(tree)`, `goToStart(tree)`, `goToEnd(tree)`, `promoteVariation(tree, id)`, `deleteFromNode(tree, id)`, `uciLineToSan(fen, uciMoves)`, `importPgn(pgn)`, `exportPgn(tree)`
  - `gameReview.ts`: `classifyMove(input: ClassifyMoveInput): Classification`, `computeAccuracy(expectedPointLosses: number[]): number`, `summarizeReview(nodes: MoveNode[]): ReviewSummary`

- [ ] **Step 1: Write failing tests in `tests/domain.test.ts` (including Review Focus items #2 and #3)**
  Assert:
  - `uciLineToSan` handles promotions (`e7e8q` → `e8=Q`), castling (`e1g1` → `O-O`), and en passant (`e5d6` → `exd6`) cleanly.
  - `importPgn` parses mainline + nested sideline variations + comments, and `exportPgn` round-trips them.
  - `evalBarPercentWhite` and `classifyMove` handle `mate 3`, `mate -1`, and transitions from `+500 cp` to `mate -2` with zero `NaN` values (`0 <= pct <= 100`, `0 <= acc <= 100`).
  - `classifyMove` returns `"book"`, `"brilliant"` (for valid sacrifice with `EP_before < 0.90`, `EP_after >= 0.55`, `ΔEP <= 0.02`), `"great"` (`EP_best - EP_second >= 0.15`), `"best"`, `"excellent"`, `"good"`, `"inaccuracy"`, `"mistake"`, `"miss"`, and `"blunder"`.
  - `lookupOpening` identifies Ruy Lopez, Sicilian Defense, and Queen's Gambit.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npx vitest run tests/domain.test.ts`
  Expected: FAIL (modules do not exist).

- [ ] **Step 3: Implement `wdl.ts`, `ecoBook.ts`, `moveTree.ts`, and `gameReview.ts`**
  - `wdl.ts`: exact Stockfish 19 cubic coefficients `as = [-142.72052667, 372.35176398, -340.71073572, 415.23490212]`, `bs = [5.93832785, 15.61267078, -30.57816876, 69.63866711]`.
  - `ecoBook.ts`: compact curated dictionary of common ECO openings keyed by normalized position FEN (board + side + castling).
  - `moveTree.ts`: normalized map of `MoveNode`s (`id`, `parentId`, `children: string[]`, `fen`, `san`, `uci`, `ply`, `comment`, `eval`, `classification`, `bestMoveUci`) for O(1) navigation and immutable React updates.
  - `gameReview.ts`: exact Expected Points Loss (`ΔEP`), material sacrifice check for `Brilliant`, and `103.1668 * exp(-0.04354 * (ΔEP * 100)) - 3.1669` accuracy formula.

- [ ] **Step 4: Run tests to verify all pass**
  Run: `npx vitest run tests/domain.test.ts`
  Expected: PASS (all assertions green).

- [ ] **Step 5: Commit**
  `git add src/lib/wdl.ts src/lib/ecoBook.ts src/lib/moveTree.ts src/lib/gameReview.ts tests/domain.test.ts && git commit -m "feat(domain): add variation move tree, SF19 WDL math, ECO book, and game review classifier"`

---

### Task 4: Browser Engine Runtime — IndexedDB NNUE Cache, Web Worker & Search-ID Fenced UCI Client

**Files:**
- Create: `src/lib/nnueCache.ts`
- Create: `public/engine/worker.js`
- Create: `src/lib/uciParser.ts`
- Create: `src/lib/engineClient.ts`
- Test: `tests/engine-client.test.ts`

**Interfaces:**
- Consumes: `public/engine/nnue/manifest.json`, `public/engine/bin/stockfish19-{relaxed,simd}.{js,wasm}`, `src/lib/moveTree.ts` (`EvalScore`, `uciLineToSan`)
- Produces:
  - `nnueCache.ts`: `loadNnueWeights(opts: { baseUrl?: string; onProgress?: (pct: number, stage: string) => void; customFile?: File }): Promise<Uint8Array>`, `clearNnueCache(): Promise<void>`
  - `uciParser.ts`: `parseUciInfoLine(line: string): ParsedInfo | null`, `parseBestMoveLine(line: string): { bestMove: string; ponder?: string } | null`
  - `engineClient.ts`: `class EngineClient` with `init(opts)`, `analyzePosition(fen, opts)`, `stop()`, `setOptions(opts)`, `evaluateOnce(fen, depth, multiPV): Promise<PositionEvalResult>`, `getBestMove(fen, opts: { movetimeMs?: number; elo?: number | null }): Promise<string>`, `dispose()`, hardware presets `getHardwarePreset(preset: "balanced" | "max" | "battery", cores: number)`

- [ ] **Step 1: Write failing tests in `tests/engine-client.test.ts` (including Review Focus items #1 and #4)**
  Assert:
  - `parseUciInfoLine` extracts `depth`, `seldepth`, `multipv`, `score` (`cp` and `mate`), `wdl: [w, d, l]`, `nodes`, `nps`, `hashfull`, and `pv: string[]`.
  - **Search-ID fencing (Review Focus #1)**: Mock worker emits delayed `info` lines from `searchId=1` after `analyzePosition(fen2)` starts `searchId=2` and sends `stop`; listener receives zero stale updates from `searchId=1` and only updates from `searchId=2`.
  - **Corrupted NNUE rejection (Review Focus #4)**: `loadNnueWeights` with a mock `fetch` returning truncated or mismatched bytes throws a descriptive SHA-256 error and never writes to IndexedDB.
  - `getHardwarePreset("balanced", 10)` returns `{ threads: 8, hashMb: 128, depthCap: 24 }`; `"battery"` returns `{ threads: 2, hashMb: 64, depthCap: 18 }`.

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npx vitest run tests/engine-client.test.ts`
  Expected: FAIL (modules missing).

- [ ] **Step 3: Implement `uciParser.ts`, `nnueCache.ts`, `public/engine/worker.js`, and `engineClient.ts`**
  - `nnueCache.ts`: respects `process.env.NEXT_PUBLIC_NNUE_BASE_URL || "/engine/nnue"`, parallel-fetches 4 chunks with byte-accurate progress, verifies full SHA-256 via `crypto.subtle.digest("SHA-256", buf)` against `manifest.sha256` before writing to IndexedDB `stockfish19-nnue-cache`.
  - `public/engine/worker.js`: module Worker importing `/engine/bin/stockfish19-${variant}.js`, receiving `{ type: "init", variant, nnueBuffer }` (transferred zero-copy), writing `/nn-1a298aa575a0.nnue` to MEMFS, calling `_sf_init()`, forwarding `postMessage({ type: "uci", line })`, and handling `{ type: "cmd", cmd }` via `ccall("sf_command", ...)`.
  - `engineClient.ts`: detects `window.crossOriginIsolated` and Relaxed SIMD via `WebAssembly.validate()`, manages monotonic `searchId` fencing, throttles UI callbacks (~25 Hz), and auto-pauses/resumes on `document.visibilityState`.

- [ ] **Step 4: Run tests to verify all pass**
  Run: `npx vitest run tests/engine-client.test.ts`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add src/lib/uciParser.ts src/lib/nnueCache.ts src/lib/engineClient.ts public/engine/worker.js tests/engine-client.test.ts && git commit -m "feat(runtime): add IndexedDB NNUE cache, WASM Web Worker, and fenced UCI client"`

---

### Task 5: Self-Hosted Board, SVG Pieces, WDL Eval Bar, Sounds & PWA Manifest

**Files:**
- Create: `public/pieces/neo/{w,b}{P,N,B,R,Q,K}.svg` (12 crisp self-hosted SVG pieces)
- Create: `public/manifest.webmanifest`, `public/icon.svg`
- Create: `src/lib/sounds.ts`
- Create: `src/components/EvalBar.tsx`
- Create: `src/components/ChessBoardPanel.tsx`
- Test: `tests/board-ui.test.tsx`

**Interfaces:**
- Consumes: `chess.js`, `src/lib/wdl.ts`, `src/lib/moveTree.ts` (`EvalScore`, `Classification`)
- Produces:
  - `EvalBar` props: `{ score: EvalScore | null; wdl?: [number, number, number]; turn: "w" | "b"; flipped: boolean; showWdl: boolean }`
  - `ChessBoardPanel` props: `{ fen: string; flipped: boolean; theme: BoardTheme; lastMove?: { from: string; to: string }; classification?: Classification; engineArrows: BoardArrow[]; onMove: (from: string, to: string, promotion?: string) => boolean; interactive: boolean; soundEnabled: boolean }`

- [ ] **Step 1: Write failing component tests in `tests/board-ui.test.tsx`**
  Assert `EvalBar` renders `+1.5` and `M3` accurately, flips cleanly when `flipped=true`, and displays W/D/L percentages when `showWdl=true`; assert `ChessBoardPanel` renders 64 squares, shows legal destination dots on piece click, and renders SVG engine arrows and classification badge (`??` / `!!`).

- [ ] **Step 2: Run tests to verify they fail**
  Run: `npx vitest run tests/board-ui.test.tsx`
  Expected: FAIL.

- [ ] **Step 3: Create self-hosted SVG pieces, PWA manifest, `sounds.ts`, `EvalBar.tsx`, and `ChessBoardPanel.tsx`**
  - Generate clean, crisp, high-contrast Staunton SVG piece files in `public/pieces/neo/` (zero external image URLs).
  - `sounds.ts`: Web Audio API oscillator/noise synthesis for move, capture, check, castle, promote.
  - `ChessBoardPanel.tsx`: pointer drag-and-drop + click-to-move, right-click drag custom user arrows & square highlights, promotion picker popover, 4 board themes (`green` Chess.com classic, `wood`, `slate`, `blue`), smooth CSS piece transitions, classification badge pill on destination square.

- [ ] **Step 4: Run tests to verify they pass**
  Run: `npx vitest run tests/board-ui.test.tsx`
  Expected: PASS.

- [ ] **Step 5: Commit**
  `git add public/pieces/ public/manifest.webmanifest public/icon.svg src/lib/sounds.ts src/components/EvalBar.tsx src/components/ChessBoardPanel.tsx tests/board-ui.test.tsx && git commit -m "feat(ui): add self-hosted SVG board, WDL eval bar, arrows, badges, and Web Audio sounds"`

---

### Task 6: Complete Chess.com-Style Analysis Workspace, Game Review, Board Editor & Play-vs-Engine

**Files:**
- Create: `src/components/EngineLinesPanel.tsx`
- Create: `src/components/MoveTreePanel.tsx`
- Create: `src/components/EvalGraph.tsx`
- Create: `src/components/GameReviewPanel.tsx`
- Create: `src/components/BoardEditorModal.tsx`
- Create: `src/components/ImportExportModal.tsx`
- Create: `src/components/PlayEngineControls.tsx`
- Create: `src/components/SettingsDrawer.tsx`
- Create: `src/components/AnalysisWorkspace.tsx`
- Modify: `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/globals.css`

**Interfaces:**
- Consumes: `EngineClient`, `moveTree.ts`, `gameReview.ts`, `ecoBook.ts`, `EvalBar`, `ChessBoardPanel`
- Produces: Complete responsive 3-column application mounted at `/` with dark/light toggle, keyboard shortcuts (`←/→/↑/↓/Home/End/F/Space`), live MultiPV analysis, Game Review + Retry Mistake drill, Board Editor, Import/Export PGN/FEN, Play vs Engine (`UCI_Elo` 1320–3190 or Max), and Hardware Preset Settings Drawer.

- [ ] **Step 1: Implement the right-hand analysis & review panels (`EngineLinesPanel`, `MoveTreePanel`, `EvalGraph`, `GameReviewPanel`)**
  Include NNUE chunk download progress bar + retry / manual local `.nnue` upload fallback, `crossOriginIsolated` banner if blocked, hover-preview on MultiPV SAN lines, clickable SVG eval graph, batch review progress + cancel, White/Black Accuracy % cards, classification summary, and interactive "Retry Mistake" mode.

- [ ] **Step 2: Implement utility modals & controls (`BoardEditorModal`, `ImportExportModal`, `PlayEngineControls`, `SettingsDrawer`)**
  Include drag-and-drop `.pgn` file dropzone, FEN/annotated PGN copy buttons, valid-FEN board editor with castling/side-to-move toggles, Play-vs-Engine side selector + Elo slider (1320–3190 + Max Strength), and Balanced / Max Strength / Battery Saver hardware presets.

- [ ] **Step 3: Wire `AnalysisWorkspace.tsx`, `src/app/layout.tsx`, `src/app/page.tsx`, and `src/app/globals.css`**
  Ensure zero Google Fonts network fetches (use system font stack / self-hosted font so COEP `require-corp` never trips on external font domains). Connect PWA `<link rel="manifest" href="/manifest.webmanifest">`.

- [ ] **Step 4: Verify TypeScript compilation, full Vitest suite, and production Next.js build**
  Run: `npx tsc --noEmit && npm test && npm run build`
  Expected: Zero TypeScript errors, all unit/component tests PASS, `next build` succeeds cleanly.

- [ ] **Step 5: Commit**
  `git add src/ && git commit -m "feat(app): build Chess.com-style analysis workspace, game review, board editor, and play-vs-engine"`

---

### Task 7: GitHub Actions Auto-Commit CI/CD, Upstream Sync & Local Auto-Commit Script

**Files:**
- Create: `.github/workflows/ci-and-wasm-sync.yml`
- Create: `.github/workflows/upstream-sync.yml`
- Create: `scripts/auto-commit.sh`
- Create: `README.md`

**Interfaces:**
- Consumes: `engine/build_wasm.sh`, `scripts/fetch-nnue.mjs`, `tests/wasm-smoke.mjs`, `package.json` scripts
- Produces: Automated CI verification, automatic WASM rebuild + commit on `engine/` changes, weekly stable-tag PR check, and executable `scripts/auto-commit.sh` (`--watch` & single-shot modes).

- [ ] **Step 1: Create `.github/workflows/ci-and-wasm-sync.yml` and `.github/workflows/upstream-sync.yml`**
  - `ci-and-wasm-sync.yml`: triggers on `push` / `pull_request` to `main`. Runs `npm ci`, `npx tsc --noEmit`, `npm test`, `npm run build`. When `engine/**` changed on `push` to `main`, installs Emscripten (`mymindstorm/setup-emsdk`), runs `bash engine/build_wasm.sh`, runs `node tests/wasm-smoke.mjs simd`, and auto-commits changed `public/engine/bin/*` with `[skip ci]` (using `contents: write`).
  - `upstream-sync.yml`: runs weekly (`cron: "0 6 * * 1"`) + `workflow_dispatch`, checks latest official `sf_19*` release tag on `official-stockfish/Stockfish`, builds & smoke-tests WASM if newer, and opens a PR via `gh pr create`.

- [ ] **Step 2: Create `scripts/auto-commit.sh` and `README.md`**
  - `scripts/auto-commit.sh`: `chmod +x`; checks for dirty git state, runs `npx tsc --noEmit && npm test`, stages changes (respecting `.gitignore` so `.nnue` is never committed), commits with timestamped/custom message, and pushes to `origin main` (triggering Vercel deploy). Supports `--watch` polling mode.
  - `README.md`: Concise 5-line quickstart, live Vercel link placeholder, keyboard shortcuts, architecture overview, and GPL-3.0 credits.

- [ ] **Step 3: Verify shell scripts syntax (`bash -n`) and commit**
  Run: `bash -n scripts/auto-commit.sh && bash -n engine/build_wasm.sh`
  Expected: Exit 0.
  `git add .github/ scripts/auto-commit.sh README.md && git commit -m "ci: add GitHub Actions WASM auto-commit, upstream sync, and local auto-commit script"`

---

### Task 8: Dedicated GitHub Repo, Vercel Production Deployment & Live Browser E2E Verification

**Files:**
- Modify: `README.md` (add live Vercel production URL)

**Interfaces:**
- Consumes: Logged-in GitHub CLI (`/Users/aditya/.local/bin/gh` as `aditya-misra346`) and Vercel MCP (`adityamisra50-9645` / `team_VUEMGxVJvTRwV6YO868lryEB`)
- Produces: Live public GitHub repo `https://github.com/aditya-misra346/stockfish19-analysis-board` and verified live Vercel production deployment.

- [ ] **Step 1: Create dedicated GitHub repository and push `main`**
  Run: `/Users/aditya/.local/bin/gh repo create stockfish19-analysis-board --public --source=. --remote=origin --push --description "Stockfish 19 multi-threaded WASM local chess analysis board (Chess.com-style UI, GPL-3.0)"`
  Expected: Repo created and `main` pushed cleanly; repo size < 10 MB (zero `.nnue` blobs in git history).

- [ ] **Step 2: Create and link Vercel project to GitHub repo & deploy to production**
  Use Vercel MCP (`create_git_project` / `create_project` linked to `aditya-misra346/stockfish19-analysis-board`, Next.js framework) and monitor deployment via `list_deployments` / `get_deployment` until `READY`. If first push needs an empty commit to trigger initial Git import deployment, push a README update with the live Vercel URL.

- [ ] **Step 3: Verify COOP/COEP/CORP headers on live production URL (Review Focus #5)**
  Run: `curl -sI <LIVE_VERCEL_URL> | grep -iE '^(http|cross-origin)'`
  Expected: `HTTP/2 200`, `cross-origin-opener-policy: same-origin`, `cross-origin-embedder-policy: require-corp`.
  Also verify `curl -sI <LIVE_VERCEL_URL>/engine/nnue/manifest.json` returns `200`, `cross-origin-resource-policy: same-origin`, and `immutable` cache control.

- [ ] **Step 4: Live end-to-end browser verification on the deployed Vercel URL**
  Open `<LIVE_VERCEL_URL>` in the browser subagent and verify:
  1. `window.crossOriginIsolated === true` and zero console errors.
  2. NNUE chunks download & load cleanly, engine badge reports `Stockfish 19 WASM` (Relaxed SIMD or SIMD), live depth climbs, MultiPV lines & arrows render, and WDL Eval Bar updates.
  3. Playing moves (`1. e4 e5 2. Nf3`) updates the board, move tree, and engine evaluation cleanly.
  4. Pasting a short PGN into Import/Game Review runs local review and renders Accuracy % + Eval Graph + move classification badges.
