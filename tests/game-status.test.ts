import { describe, it, expect } from "vitest";
import { getGameOverInfo } from "@/lib/gameStatus";
import { START_FEN } from "@/lib/moveTree";

// Fool's mate: White is checkmated (Black won)
const WHITE_MATED_FEN = "rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3";
// Scholar's mate: Black is checkmated (White won)
const BLACK_MATED_FEN = "r1bqkb1r/pppp1Qpp/2n2n2/4p3/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 4";
// Stalemate: Black to move, no legal moves, not in check
const STALEMATE_FEN = "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1";

describe("getGameOverInfo", () => {
  it("returns null for ongoing positions", () => {
    expect(getGameOverInfo(START_FEN, { playMode: true, userColor: "w" })).toBeNull();
  });

  it("reports AddyIntelligence win when user playing White is checkmated", () => {
    const info = getGameOverInfo(WHITE_MATED_FEN, { playMode: true, userColor: "w" });
    expect(info).not.toBeNull();
    expect(info?.reason).toBe("checkmate");
    expect(info?.winner).toBe("b");
    expect(info?.tone).toBe("loss");
    expect(info?.title).toMatch(/AddyIntelligence Wins/i);
    expect(info?.subtitle).toMatch(/checkmated/i);
  });

  it("reports AddyIntelligence win when user playing Black is checkmated", () => {
    const info = getGameOverInfo(BLACK_MATED_FEN, { playMode: true, userColor: "b" });
    expect(info?.reason).toBe("checkmate");
    expect(info?.winner).toBe("w");
    expect(info?.tone).toBe("loss");
    expect(info?.title).toMatch(/AddyIntelligence Wins/i);
  });

  it("reports User win when user checkmates Stockfish", () => {
    const info = getGameOverInfo(BLACK_MATED_FEN, { playMode: true, userColor: "w" });
    expect(info?.reason).toBe("checkmate");
    expect(info?.winner).toBe("w");
    expect(info?.tone).toBe("win");
    expect(info?.title).toMatch(/You Win/i);
  });

  it("reports stalemate draw cleanly", () => {
    const info = getGameOverInfo(STALEMATE_FEN, { playMode: true, userColor: "w" });
    expect(info?.reason).toBe("stalemate");
    expect(info?.winner).toBeNull();
    expect(info?.tone).toBe("draw");
    expect(info?.subtitle).toMatch(/Stalemate/i);
  });

  it("reports neutral checkmate message outside Play mode", () => {
    const info = getGameOverInfo(WHITE_MATED_FEN);
    expect(info?.reason).toBe("checkmate");
    expect(info?.tone).toBe("neutral");
    expect(info?.title).toMatch(/Black Wins/i);
  });
});
