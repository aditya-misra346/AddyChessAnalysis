/**
 * Game Review move classifier (WDL Expected-Points Loss) and CAPS-style Accuracy %.
 */
import { Chess } from "chess.js";
import type { Classification, MoveNode } from "./moveTree";

export interface ClassifyMoveInput {
  isBook: boolean;
  isBestMove: boolean;
  epBeforeBest: number; // [0..1] mover's expected points before move (best line)
  epAfterPlayed: number; // [0..1] mover's expected points after played move
  epBeforeSecondBest?: number; // [0..1] mover's expected points of MultiPV #2
  isSacrifice: boolean;
  opponentJustErred?: boolean;
  allowedForcedMate?: boolean;
}

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0.5;
  return Math.max(0, Math.min(1, v));
}

export function classifyMove(input: ClassifyMoveInput): Classification {
  if (input.isBook) return "book";

  const epBest = clamp01(input.epBeforeBest);
  const epAfter = clamp01(input.epAfterPlayed);
  const loss = Math.max(0, epBest - epAfter);

  if (input.allowedForcedMate && epBest > 0.15) {
    return "blunder";
  }

  // Brilliant: genuine piece sacrifice that maintains/improves an unclear/winning position
  if (
    input.isSacrifice &&
    loss <= 0.02 &&
    epBest < 0.9 &&
    epAfter >= 0.55
  ) {
    return "brilliant";
  }

  // Great: only winning/saving move where 2nd best is notably worse
  if (
    (input.isBestMove || loss <= 0.01) &&
    input.epBeforeSecondBest !== undefined &&
    Number.isFinite(input.epBeforeSecondBest) &&
    epBest - clamp01(input.epBeforeSecondBest) >= 0.15
  ) {
    return "great";
  }

  if (input.isBestMove || loss <= 0.005) return "best";
  if (loss <= 0.02) return "excellent";
  if (loss <= 0.05) return "good";
  if (loss <= 0.1) return "inaccuracy";

  // Miss: failed to punish opponent's recent error when a winning chance existed
  if (input.opponentJustErred && epBest >= 0.7 && loss >= 0.15) {
    return "miss";
  }

  if (loss <= 0.2) return "mistake";
  return "blunder";
}

/**
 * Heuristic check for whether a move sacrifices non-pawn material (piece moved
 * onto a square attacked by opponent without equal capture, leaving material down).
 */
export function detectMaterialSacrifice(fenBefore: string, uci: string): boolean {
  try {
    const chess = new Chess(fenBefore);
    const mover = chess.turn();
    const beforeMat = sideMaterial(chess, mover) - sideMaterial(chess, mover === "w" ? "b" : "w");
    const m = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length === 5 ? uci[4] : undefined,
    });
    if (!m || m.piece === "p" || m.piece === "k") return false;
    // Check if opponent can capture the moved piece immediately for net gain
    const oppMoves = chess.moves({ verbose: true }).filter((om) => om.to === m.to);
    if (oppMoves.length === 0) return false;
    let maxOppGain = 0;
    for (const om of oppMoves) {
      const copy = new Chess(chess.fen());
      copy.move(om);
      const afterMat = sideMaterial(copy, mover) - sideMaterial(copy, mover === "w" ? "b" : "w");
      maxOppGain = Math.max(maxOppGain, beforeMat - afterMat);
    }
    return maxOppGain >= 2;
  } catch {
    return false;
  }
}

const PIECE_VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function sideMaterial(chess: Chess, color: "w" | "b"): number {
  let sum = 0;
  for (const row of chess.board()) {
    for (const cell of row) {
      if (cell && cell.color === color) sum += PIECE_VAL[cell.type] ?? 0;
    }
  }
  return sum;
}

/**
 * Computes CAPS-style accuracy percentage (0..100) from Expected Points Losses [0..1].
 */
export function computeAccuracy(expectedPointLosses: number[]): number {
  const valid = expectedPointLosses.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return 100;
  const moveAccs = valid.map((loss) => {
    const pctLoss = Math.max(0, Math.min(100, loss * 100));
    const raw = 103.1668 * Math.exp(-0.04354 * pctLoss) - 3.1669;
    return Math.max(0, Math.min(100, raw));
  });
  const mean = moveAccs.reduce((a, b) => a + b, 0) / moveAccs.length;
  return Math.round(mean * 10) / 10;
}

export interface ReviewSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  whiteCounts: Record<Classification, number>;
  blackCounts: Record<Classification, number>;
  mistakeNodeIds: string[];
}

function emptyCounts(): Record<Classification, number> {
  return {
    book: 0,
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

export function summarizeReview(nodes: MoveNode[]): ReviewSummary {
  const whiteLosses: number[] = [];
  const blackLosses: number[] = [];
  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  const mistakeNodeIds: string[] = [];

  for (const n of nodes) {
    if (n.ply === 0 || !n.classification) continue;
    const isWhite = n.ply % 2 === 1;
    if (isWhite) {
      whiteCounts[n.classification]++;
      if (n.epLoss !== undefined) whiteLosses.push(n.epLoss);
    } else {
      blackCounts[n.classification]++;
      if (n.epLoss !== undefined) blackLosses.push(n.epLoss);
    }
    if (
      n.classification === "inaccuracy" ||
      n.classification === "mistake" ||
      n.classification === "miss" ||
      n.classification === "blunder"
    ) {
      mistakeNodeIds.push(n.id);
    }
  }

  return {
    whiteAccuracy: computeAccuracy(whiteLosses),
    blackAccuracy: computeAccuracy(blackLosses),
    whiteCounts,
    blackCounts,
    mistakeNodeIds,
  };
}
