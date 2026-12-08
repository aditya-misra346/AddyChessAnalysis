/**
 * Stockfish 19 calibrated cubic WDL model and evaluation formatting helpers.
 * Coefficients directly extracted from Stockfish 19 src/uci.cpp (lines 537-563).
 */

export type EvalScore =
  | { type: "cp"; value: number }
  | { type: "mate"; value: number };

const AS = [-142.72052667, 372.35176398, -340.71073572, 415.23490212] as const;
const BS = [5.93832785, 15.61267078, -30.57816876, 69.63866711] as const;

export function winRateParams(material = 58): { a: number; b: number } {
  const m = Math.max(17, Math.min(78, material)) / 58.0;
  const a = ((AS[0] * m + AS[1]) * m + AS[2]) * m + AS[3];
  const b = ((BS[0] * m + BS[1]) * m + BS[2]) * m + BS[3];
  return { a, b };
}

/**
 * Computes material count (P=1, N=3, B=3, R=5, Q=9) from a FEN string.
 */
export function materialFromFen(fen: string): number {
  const placement = fen.split(" ")[0] ?? "";
  let total = 0;
  for (const ch of placement) {
    switch (ch.toLowerCase()) {
      case "p":
        total += 1;
        break;
      case "n":
      case "b":
        total += 3;
        break;
      case "r":
        total += 5;
        break;
      case "q":
        total += 9;
        break;
    }
  }
  return total;
}

/**
 * Converts a normalized UCI EvalScore (side-to-move or White perspective)
 * into expected score in [0, 1] using Stockfish 19's WDL logistic model.
 * Recall Stockfish normalizes +100 cp to internal value `a` (50% win).
 */
export function evalScoreToWinProb(score: EvalScore, material = 58): number {
  if (score.type === "mate") {
    if (score.value > 0) return 1;
    if (score.value < 0) return 0;
    return 0.5;
  }
  if (!Number.isFinite(score.value)) return 0.5;
  const { a, b } = winRateParams(material);
  const internalV = (score.value * a) / 100;
  const win = 1 / (1 + Math.exp((a - internalV) / b));
  const loss = 1 / (1 + Math.exp((a + internalV) / b));
  const draw = Math.max(0, 1 - win - loss);
  const expected = win + 0.5 * draw;
  return Math.max(0, Math.min(1, Number.isFinite(expected) ? expected : 0.5));
}

/**
 * Returns White's expected-points percentage [0, 100] for the vertical EvalBar.
 * `score` is expected in White's perspective (+ = White better, - = Black better).
 * If Stockfish `wdl` ([win, draw, loss] permille from side-to-move perspective)
 * is provided alongside `turn`, it is used directly.
 */
export function evalBarPercentWhite(
  score: EvalScore | null,
  wdl?: [number, number, number],
  turn: "w" | "b" = "w",
  material = 58
): number {
  if (!score) return 50;
  if (score.type === "mate") {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  if (wdl && wdl.length === 3 && wdl.every((n) => Number.isFinite(n))) {
    const [w, d, l] = wdl;
    const sum = w + d + l;
    if (sum > 0) {
      const stmEp = (w + 0.5 * d) / sum;
      const whiteEp = turn === "w" ? stmEp : 1 - stmEp;
      return Math.max(2, Math.min(98, whiteEp * 100));
    }
  }
  const ep = evalScoreToWinProb(score, material);
  return Math.max(2, Math.min(98, ep * 100));
}

/**
 * Converts a side-to-move EvalScore from UCI into White's perspective.
 */
export function toWhitePerspective(score: EvalScore, turn: "w" | "b"): EvalScore {
  if (turn === "w") return score;
  return { type: score.type, value: -score.value };
}

/**
 * Converts a White-perspective EvalScore to expected points [0, 1] for `side`.
 */
export function expectedPointsForSide(
  whiteScore: EvalScore,
  side: "w" | "b",
  whiteWdl?: [number, number, number],
  material = 58
): number {
  if (whiteScore.type === "mate") {
    if (whiteScore.value > 0) return side === "w" ? 1 : 0;
    if (whiteScore.value < 0) return side === "w" ? 0 : 1;
    return 0.5;
  }
  if (whiteWdl && whiteWdl.every((n) => Number.isFinite(n))) {
    const [w, d, l] = whiteWdl;
    const sum = w + d + l;
    if (sum > 0) {
      const whiteEp = (w + 0.5 * d) / sum;
      return side === "w" ? whiteEp : 1 - whiteEp;
    }
  }
  const whiteEp = evalScoreToWinProb(whiteScore, material);
  return side === "w" ? whiteEp : 1 - whiteEp;
}

/**
 * Formats a White-perspective score for display (e.g. "+1.45", "-0.80", "M3", "-M2").
 */
export function formatEvalScore(score: EvalScore | null): string {
  if (!score) return "0.00";
  if (score.type === "mate") {
    if (score.value === 0) return "0.00";
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }
  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.005) return "0.00";
  const sign = pawns > 0 ? "+" : "-";
  return `${sign}${Math.abs(pawns).toFixed(2)}`;
}
