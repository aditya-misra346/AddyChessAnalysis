import type { EngineSnapshot } from "./engineClient";
import { parseUciMove } from "./moveTree";

export interface StableArrow {
  from: string;
  to: string;
  color: string;
  opacity: number;
}

/**
 * Minimum search depth before locking board arrows when running in Infinite / Max Power mode
 * (where UCI `bestmove` is never sent until the user stops or changes position).
 */
export const INFINITE_LOCK_DEPTH = 22;

const ARROW_COLORS = ["#22c55e", "#eab308", "#111827"] as const;
const ARROW_OPACITIES = [0.85, 0.8, 0.72] as const;

/**
 * Returns true only when the engine has finished analyzing (or reached confident deep depth
 * in infinite mode) so board arrows never flicker or switch mid-search.
 */
export function isSnapshotReadyForArrows(
  snapshot: EngineSnapshot | null,
  fen: string,
  targetDepth: number | null,
  expectedLines: number
): boolean {
  if (!snapshot || snapshot.fen !== fen || snapshot.lines.length === 0) {
    return false;
  }

  // Finite-depth analysis (default Balanced / Battery): wait until full search completes
  if (targetDepth !== null) {
    return snapshot.isFinal;
  }

  // Infinite analysis: show once bestmove arrives or all expected lines reach confident depth
  if (snapshot.isFinal) return true;
  if (snapshot.depth < INFINITE_LOCK_DEPTH) return false;

  const needed = Math.max(1, Math.min(3, expectedLines));
  if (snapshot.lines.length < needed) return false;

  return snapshot.lines.slice(0, needed).every((line) => line.depth >= INFINITE_LOCK_DEPTH);
}

/**
 * Extracts up to 3 arrows from a finalized snapshot:
 * #1 Best = Green, #2 Second Best = Yellow, #3 Third Best = Black.
 */
export function buildArrowsFromSnapshot(snapshot: EngineSnapshot): StableArrow[] {
  return snapshot.lines
    .slice(0, 3)
    .map((line, i): StableArrow | null => {
      const m = line.pvUci[0] ? parseUciMove(line.pvUci[0]) : null;
      if (!m) return null;
      return {
        from: m.from,
        to: m.to,
        color: ARROW_COLORS[i] ?? "#111827",
        opacity: ARROW_OPACITIES[i] ?? 0.72,
      };
    })
    .filter((x): x is StableArrow => x !== null);
}
