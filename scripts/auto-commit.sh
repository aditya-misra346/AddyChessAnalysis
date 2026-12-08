#!/usr/bin/env bash
# Auto-commit & push verified local updates straight to origin/main (auto-deploys to Vercel).
# Usage:
#   ./scripts/auto-commit.sh                  # Single-shot: verify, commit, push
#   ./scripts/auto-commit.sh "feat: my edit"  # Single-shot with custom commit message
#   ./scripts/auto-commit.sh --watch          # Continuously watch every 15s and auto-commit verified edits
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${ROOT_DIR}"

commit_once() {
  local custom_msg="${1:-}"
  if [ -z "$(git status --porcelain)" ]; then
    return 0
  fi

  echo "[auto-commit] Running typecheck and tests before committing..."
  npx tsc --noEmit
  npm test

  git add -A
  # Safety check: never accidentally stage large .nnue blobs
  if git diff --cached --name-only | grep -qE '\.nnue$|public/engine/nnue/'; then
    echo "[auto-commit] Refusing to commit .nnue binary weights!" >&2
    git reset HEAD -- '*.nnue' 'public/engine/nnue/' 2>/dev/null || true
  fi

  if git diff --cached --quiet; then
    echo "[auto-commit] No committable changes."
    return 0
  fi

  local msg="${custom_msg:-chore(auto): sync updates $(date -u '+%Y-%m-%d %H:%M:%S UTC')}"
  git commit -m "${msg}"
  git push origin main
  echo "[auto-commit] Pushed to origin/main -> Vercel production deployment triggered."
}

if [ "${1:-}" = "--watch" ]; then
  echo "[auto-commit] Watching ${ROOT_DIR} (Ctrl+C to stop)..."
  while true; do
    commit_once "" || echo "[auto-commit] Verification failed; waiting for next save..."
    sleep 15
  done
else
  commit_once "${1:-}"
fi
