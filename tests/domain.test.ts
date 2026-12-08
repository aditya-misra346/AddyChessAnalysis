import { describe, it, expect } from "vitest";
import {
  evalScoreToWinProb,
  evalBarPercentWhite,
  formatEvalScore,
} from "@/lib/wdl";
import { lookupOpening } from "@/lib/ecoBook";
import {
  createTree,
  addMove,
  stepBack,
  stepForward,
  goToStart,
  goToEnd,
  promoteVariation,
  deleteFromNode,
  uciLineToSan,
  importPgn,
  exportPgn,
} from "@/lib/moveTree";
import { classifyMove, computeAccuracy, summarizeReview } from "@/lib/gameReview";

describe("WDL & Eval formatting", () => {
  it("maps equal position to ~50% win bar and +100 cp to high advantage", () => {
    const even = evalBarPercentWhite({ type: "cp", value: 0 }, [120, 760, 120], "w");
    expect(even).toBeCloseTo(50, 0);

    const whiteUp = evalBarPercentWhite({ type: "cp", value: 300 }, undefined, "w");
    expect(whiteUp).toBeGreaterThan(70);
    expect(whiteUp).toBeLessThan(100);
  });

  it("handles forced mate scores without NaN (Review Focus #3)", () => {
    const mateForWhite = evalBarPercentWhite({ type: "mate", value: 3 }, undefined, "w");
    const mateForBlack = evalBarPercentWhite({ type: "mate", value: -2 }, undefined, "w");
    expect(Number.isNaN(mateForWhite)).toBe(false);
    expect(Number.isNaN(mateForBlack)).toBe(false);
    expect(mateForWhite).toBe(100);
    expect(mateForBlack).toBe(0);
    expect(formatEvalScore({ type: "mate", value: 3 })).toBe("M3");
    expect(formatEvalScore({ type: "mate", value: -2 })).toBe("-M2");
    expect(formatEvalScore({ type: "cp", value: 145 })).toBe("+1.45");
    expect(formatEvalScore({ type: "cp", value: -80 })).toBe("-0.80");
    expect(evalScoreToWinProb({ type: "mate", value: 1 }, 30)).toBe(1);
    expect(evalScoreToWinProb({ type: "mate", value: -1 }, 30)).toBe(0);
  });
});

describe("ECO Opening Book", () => {
  it("detects Ruy Lopez, Sicilian Defense, and Queen's Gambit", () => {
    let t = createTree();
    for (const m of ["e4", "e5", "Nf3", "Nc6", "Bb5"]) t = addMove(t, m);
    expect(lookupOpening(t.nodes[t.currentId].fen)?.name).toMatch(/Ruy Lopez/i);

    t = createTree();
    for (const m of ["e4", "c5"]) t = addMove(t, m);
    expect(lookupOpening(t.nodes[t.currentId].fen)?.name).toMatch(/Sicilian/i);

    t = createTree();
    for (const m of ["d4", "d5", "c4"]) t = addMove(t, m);
    expect(lookupOpening(t.nodes[t.currentId].fen)?.name).toMatch(/Queen's Gambit/i);
  });
});

describe("Variation Move Tree & Special Moves (Review Focus #2)", () => {
  it("converts promotions, castling, and en passant from UCI to SAN cleanly", () => {
    // Promotion
    const promoFen = "7k/4P3/8/8/8/8/8/4K3 w - - 0 1";
    expect(uciLineToSan(promoFen, ["e7e8q"])).toEqual(["e8=Q+"]);

    // Castling
    const castleFen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    expect(uciLineToSan(castleFen, ["e1g1", "e8c8"])).toEqual(["O-O", "O-O-O"]);

    // En passant
    const epFen = "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1";
    expect(uciLineToSan(epFen, ["e5d6"])).toEqual(["exd6"]);
  });

  it("supports branching variations, promotion of sidelines, deletion, and PGN round-trip", () => {
    let t = createTree();
    t = addMove(t, "e4");
    t = addMove(t, "e5");
    t = stepBack(t);
    t = addMove(t, "c5"); // sideline 1...c5
    const sicilianId = t.currentId;
    const afterE4 = t.nodes[t.nodes[sicilianId].parentId!];
    expect(afterE4.children).toHaveLength(2);

    t = promoteVariation(t, sicilianId);
    expect(t.nodes[afterE4.id].children[0]).toBe(sicilianId);

    const pgn = exportPgn(t);
    expect(pgn).toContain("1. e4 c5");
    expect(pgn).toContain("(1... e5)");

    const parsed = importPgn(pgn);
    const rootChildren = parsed.nodes[parsed.rootId].children;
    expect(parsed.nodes[rootChildren[0]].san).toBe("e4");
    const replies = parsed.nodes[rootChildren[0]].children.map((id) => parsed.nodes[id].san);
    expect(replies).toContain("c5");
    expect(replies).toContain("e5");

    const trimmed = deleteFromNode(goToEnd(goToStart(t)), sicilianId);
    expect(trimmed.nodes[sicilianId]).toBeUndefined();
    expect(stepForward(goToStart(trimmed)).currentId).toBe(afterE4.id);
  });
});

describe("Game Review Classifier & Accuracy (Review Focus #3)", () => {
  it("classifies book, best, brilliant, great, inaccuracy, mistake, miss, and blunder", () => {
    expect(
      classifyMove({
        isBook: true,
        isBestMove: true,
        epBeforeBest: 0.52,
        epAfterPlayed: 0.52,
        isSacrifice: false,
      })
    ).toBe("book");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: true,
        epBeforeBest: 0.65,
        epAfterPlayed: 0.64,
        isSacrifice: true,
      })
    ).toBe("brilliant");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: true,
        epBeforeBest: 0.72,
        epAfterPlayed: 0.72,
        epBeforeSecondBest: 0.5,
        isSacrifice: false,
      })
    ).toBe("great");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: false,
        epBeforeBest: 0.6,
        epAfterPlayed: 0.53,
        isSacrifice: false,
      })
    ).toBe("inaccuracy");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: false,
        epBeforeBest: 0.6,
        epAfterPlayed: 0.45,
        isSacrifice: false,
      })
    ).toBe("mistake");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: false,
        epBeforeBest: 0.82,
        epAfterPlayed: 0.55,
        opponentJustErred: true,
        isSacrifice: false,
      })
    ).toBe("miss");

    expect(
      classifyMove({
        isBook: false,
        isBestMove: false,
        epBeforeBest: 0.65,
        epAfterPlayed: 0.2,
        isSacrifice: false,
      })
    ).toBe("blunder");
  });

  it("computes bounded accuracy without NaN even on mate transitions", () => {
    const accPerfect = computeAccuracy([0, 0, 0]);
    expect(accPerfect).toBeGreaterThanOrEqual(99);
    expect(accPerfect).toBeLessThanOrEqual(100);

    const accMixed = computeAccuracy([0, 0.04, 0.25, 0.99]);
    expect(Number.isNaN(accMixed)).toBe(false);
    expect(accMixed).toBeGreaterThanOrEqual(0);
    expect(accMixed).toBeLessThan(85);

    const summary = summarizeReview([]);
    expect(summary.whiteAccuracy).toBe(100);
    expect(summary.blackAccuracy).toBe(100);
  });
});
