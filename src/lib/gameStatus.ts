import { Chess } from "chess.js";

export type GameOverReason = "checkmate" | "stalemate" | "insufficient" | "draw";
export type GameOverTone = "win" | "loss" | "draw" | "neutral";

export interface GameOverInfo {
  reason: GameOverReason;
  winner: "w" | "b" | null;
  title: string;
  subtitle: string;
  tone: GameOverTone;
}

export function getGameOverInfo(
  fen: string,
  context?: { playMode: boolean; userColor: "w" | "b" }
): GameOverInfo | null {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return null;
  }

  if (!chess.isGameOver()) return null;

  if (chess.isCheckmate()) {
    const loser: "w" | "b" = chess.turn();
    const winner: "w" | "b" = loser === "w" ? "b" : "w";
    const winnerName = winner === "w" ? "White" : "Black";
    const loserName = loser === "w" ? "White" : "Black";

    if (context?.playMode) {
      if (winner === context.userColor) {
        return {
          reason: "checkmate",
          winner,
          title: "Checkmate — You Win!",
          subtitle: `Game over · You checkmated AddyIntelligence (${winnerName} wins).`,
          tone: "win",
        };
      }
      return {
        reason: "checkmate",
        winner,
        title: "Checkmate — AddyIntelligence Wins",
        subtitle: `Game over · You have been checkmated (${winnerName} wins).`,
        tone: "loss",
      };
    }

    return {
      reason: "checkmate",
      winner,
      title: `Checkmate — ${winnerName} Wins`,
      subtitle: `Game over · ${loserName} is checkmated.`,
      tone: "neutral",
    };
  }

  if (chess.isStalemate()) {
    return {
      reason: "stalemate",
      winner: null,
      title: "Game Over — Draw",
      subtitle: "Stalemate · No legal moves available.",
      tone: "draw",
    };
  }

  if (chess.isInsufficientMaterial()) {
    return {
      reason: "insufficient",
      winner: null,
      title: "Game Over — Draw",
      subtitle: "Insufficient material to checkmate.",
      tone: "draw",
    };
  }

  return {
    reason: "draw",
    winner: null,
    title: "Game Over — Draw",
    subtitle: "Draw by repetition or 50-move rule.",
    tone: "draw",
  };
}
