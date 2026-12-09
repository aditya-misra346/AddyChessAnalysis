/**
 * Computes captured pieces and material advantage for White and Black from a FEN string
 * (Chess.com-style: shows opponent pieces each side has captured + net "+N" advantage).
 */

export type CapturedPieceType = "q" | "r" | "b" | "n" | "p";

export interface SideMaterialInfo {
  /** Opponent pieces captured by this side, sorted high-to-low (Q, R, B, N, P). */
  captured: CapturedPieceType[];
  /** Net material advantage in pawns (> 0 only when this side is ahead, else 0). */
  advantage: number;
  /** Remaining material value on the board for this side. */
  material: number;
}

export interface MaterialBalance {
  white: SideMaterialInfo;
  black: SideMaterialInfo;
}

const START_COUNTS: Record<CapturedPieceType, number> = {
  q: 1,
  r: 2,
  b: 2,
  n: 2,
  p: 8,
};

const PIECE_VALUES: Record<CapturedPieceType, number> = {
  q: 9,
  r: 5,
  b: 3,
  n: 3,
  p: 1,
};

const ORDER: CapturedPieceType[] = ["q", "r", "b", "n", "p"];

export function getMaterialBalance(fen: string): MaterialBalance {
  const placement = fen.split(" ")[0] ?? "";
  const wCounts: Record<CapturedPieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
  const bCounts: Record<CapturedPieceType, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };

  for (const ch of placement) {
    const lower = ch.toLowerCase();
    if (lower !== "q" && lower !== "r" && lower !== "b" && lower !== "n" && lower !== "p") {
      continue;
    }
    if (ch === lower) {
      bCounts[lower] += 1;
    } else {
      wCounts[lower] += 1;
    }
  }

  let whiteMaterial = 0;
  let blackMaterial = 0;
  const capturedByWhite: CapturedPieceType[] = [];
  const capturedByBlack: CapturedPieceType[] = [];

  for (const type of ORDER) {
    whiteMaterial += wCounts[type] * PIECE_VALUES[type];
    blackMaterial += bCounts[type] * PIECE_VALUES[type];

    const missingBlack = Math.max(0, START_COUNTS[type] - bCounts[type]);
    for (let i = 0; i < missingBlack; i++) capturedByWhite.push(type);

    const missingWhite = Math.max(0, START_COUNTS[type] - wCounts[type]);
    for (let i = 0; i < missingWhite; i++) capturedByBlack.push(type);
  }

  const diff = whiteMaterial - blackMaterial;

  return {
    white: {
      captured: capturedByWhite,
      advantage: diff > 0 ? diff : 0,
      material: whiteMaterial,
    },
    black: {
      captured: capturedByBlack,
      advantage: diff < 0 ? Math.abs(diff) : 0,
      material: blackMaterial,
    },
  };
}
