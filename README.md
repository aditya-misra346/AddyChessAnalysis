# Stockfish 19 Analysis Board

**Live Production App:** https://stockfish19-analysis-board.vercel.app  
**Repository:** https://github.com/aditya-misra346/stockfish19-analysis-board

A free, 100% local, Chess.com-style chess analysis board and Game Review web application powered by **Stockfish 19** compiled to **multi-threaded WebAssembly SIMD (`wasm32-relaxed-simd` & `wasm32`)** with Stockfish 19's unified triple-feature NNUE (`nn-1a298aa575a0.nnue`).

- **Zero install on macOS & Windows 11**: Runs directly in Chrome, Edge, Brave, Firefox, or Safari (and installable as a PWA desktop window).
- **Near-native Stockfish 19 strength (~3500–3600+ Elo)**: Uses Stockfish 19's exact `(86896 -> 1024 -> 32 -> 32 -> 1) x 8` unified NNUE (`HalfKAv2_hm` + `FullThreats` + `PP_3Wide`), cached offline in IndexedDB after the first load.
- **Chess.com-style features**: WDL Evaluation Bar, MultiPV lines & board arrows, full variation move tree, interactive Eval Graph, free local Game Review (WDL move classifications + Accuracy % + Retry Mistake drill), Board Editor, PGN/FEN import & export, Play vs Stockfish 19 (`UCI_Elo` 1320–3190 or Max), and laptop-friendly Balanced / Max / Battery hardware presets.

## Quickstart (Local Development)

```bash
npm install
npm run fetch-nnue   # Downloads & chunks nn-1a298aa575a0.nnue into public/engine/nnue/ (gitignored)
npm run dev          # Opens http://localhost:3000 with COOP/COEP multi-threading enabled
```

## Auto-Commit & Vercel Auto-Deploy

- Every push to `main` automatically deploys to Vercel production.
- Use `./scripts/auto-commit.sh` (or `./scripts/auto-commit.sh --watch`) to run typecheck + tests and auto-commit & push local changes directly to `main`.
- GitHub Actions workflow templates (`ci-and-wasm-sync.yml` and `upstream-sync.yml`) are ready in `docs/workflows/`. To activate them on GitHub, grant `workflow` scope once and move them into `.github/workflows/`:
  ```bash
  gh auth refresh -s workflow
  mkdir -p .github/workflows && mv docs/workflows/*.yml .github/workflows/
  git add -A && git commit -m "ci: enable GitHub Actions workflows" && git push
  ```

## Keyboard Shortcuts

- `←` / `→` — Step back / forward
- `Home` / `End` — Jump to start / end of line
- `F` — Flip board
- `Space` — Pause / resume Stockfish 19
- **Right-click drag** — Draw custom arrows / highlight squares

## License & Attribution

Distributed under the **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE](./LICENSE) and [AUTHORS](./AUTHORS). Powered by [Stockfish 19](https://stockfishchess.org/).
