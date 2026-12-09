import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent, act } from "@testing-library/react";
import { EvalBar } from "@/components/EvalBar";
import { ChessBoardPanel } from "@/components/ChessBoardPanel";
import { EngineLinesPanel } from "@/components/EngineLinesPanel";
import { SiteFooter } from "@/components/SiteFooter";
import { Tooltip } from "@/components/Tooltip";
import { PlayEngineControls } from "@/components/PlayEngineControls";
import { CapturedPiecesBar } from "@/components/CapturedPiecesBar";
import { getMaterialBalance } from "@/lib/capturedPieces";
import { buildArrowsFromSnapshot, isSnapshotReadyForArrows, INFINITE_LOCK_DEPTH } from "@/lib/engineArrows";
import type { EngineSnapshot } from "@/lib/engineClient";
import { START_FEN } from "@/lib/moveTree";

describe("EvalBar", () => {
  it("renders positive/negative cp and mate scores without WDL percentages below the bar", () => {
    const { getByText, queryByText, rerender } = render(
      <EvalBar
        score={{ type: "cp", value: 150 }}
        wdl={[480, 420, 100]}
        turn="w"
        flipped={false}
      />
    );
    expect(getByText("+1.50")).toBeTruthy();
    expect(queryByText(/48%/)).toBeNull();
    expect(queryByText(/42%/)).toBeNull();
    expect(queryByText(/10%/)).toBeNull();

    rerender(
      <EvalBar
        score={{ type: "cp", value: -1245 }}
        turn="w"
        flipped={false}
      />
    );
    expect(getByText("-12")).toBeTruthy();

    rerender(
      <EvalBar
        score={{ type: "mate", value: 3 }}
        turn="w"
        flipped={true}
      />
    );
    expect(getByText("M3")).toBeTruthy();
  });
});

describe("ChessBoardPanel", () => {
  it("renders 64 squares, shows legal move targets on click, arrows, and classification badge", () => {
    const onMove = vi.fn(() => true);
    const { container, getByTestId, getByText } = render(
      <ChessBoardPanel
        fen={START_FEN}
        flipped={false}
        theme="green"
        lastMove={{ from: "e2", to: "e4" }}
        classification="brilliant"
        engineArrows={[{ from: "e2", to: "e4", color: "#22c55e" }]}
        onMove={onMove}
        interactive={true}
        soundEnabled={false}
      />
    );

    const squares = container.querySelectorAll("[data-square]");
    expect(squares).toHaveLength(64);
    expect(getByText("!!")).toBeTruthy();
    expect(container.querySelectorAll("svg line, svg path.board-arrow").length).toBeGreaterThan(0);

    // Click white pawn on e2 -> legal move target dot appears on e4 -> click e4 invokes onMove
    fireEvent.click(getByTestId("sq-e2"));
    expect(getByTestId("legal-e4")).toBeTruthy();
    fireEvent.click(getByTestId("sq-e4"));
    expect(onMove).toHaveBeenCalledWith("e2", "e4", undefined);
  });
});

describe("SiteFooter", () => {
  it("renders 'Made by Aditya Misra' branding cleanly without Stockfish footer line", () => {
    const { getByText, queryByText } = render(<SiteFooter />);
    expect(getByText(/Made by Aditya Misra/i)).toBeTruthy();
    expect(queryByText(/Powered by Stockfish 19 WASM/i)).toBeNull();
  });
});

describe("EngineLinesPanel branding & arrow legend", () => {
  it("shows AddyIntelligence, hides technical node/hash/WASM telemetry, and shows arrow legend", () => {
    const { getByText, queryByText } = render(
      <EngineLinesPanel
        status="ready"
        progressPct={100}
        progressStage="Ready"
        errorMessage={null}
        crossOriginIsolated={true}
        variant="simd"
        snapshot={{
          fen: START_FEN,
          depth: 24,
          seldepth: 47,
          nodes: 11528000,
          nps: 3480000,
          hashfull: 418,
          isFinal: true,
          lines: [
            {
              multipv: 1,
              depth: 24,
              seldepth: 47,
              score: { type: "cp", value: 24 },
              pvUci: ["e2e4", "e7e5"],
              pvSan: ["e4", "e5"],
            },
          ],
        }}
        paused={false}
        infiniteMode={false}
        depthCap={24}
        onTogglePause={() => {}}
        onToggleInfinite={() => {}}
        onClickPvMove={() => {}}
        onHoverPvMove={() => {}}
        onRetryInit={() => {}}
        onUploadCustomNnue={() => {}}
      />
    );
    expect(getByText("AddyIntelligence")).toBeTruthy();
    expect(queryByText(/WASM SIMD128/i)).toBeNull();
    expect(queryByText(/MN\/s/i)).toBeNull();
    expect(queryByText(/nodes/i)).toBeNull();
    expect(queryByText(/hash/i)).toBeNull();
    expect(getByText(/Green = Best/i)).toBeTruthy();
    expect(getByText(/Yellow = 2nd Best/i)).toBeTruthy();
    expect(getByText(/Black = 3rd Best/i)).toBeTruthy();
  });
});

describe("Tooltip", () => {
  it("opens quickly (~150ms) on mouse/trackpad hover, ignores touch, and closes on leave", () => {
    vi.useFakeTimers();
    try {
      const { queryByRole, getByRole, getByText } = render(
        <Tooltip
          title="Reset Board"
          description="Clear all moves and start fresh from the opening position."
        >
          <button type="button">Reset</button>
        </Tooltip>
      );

      const wrapper = getByText("Reset").parentElement!;
      expect(queryByRole("tooltip")).toBeNull();

      // Touch interaction should NOT open tooltip
      fireEvent.touchStart(wrapper);
      fireEvent.pointerEnter(wrapper);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(queryByRole("tooltip")).toBeNull();

      // After touch window passes, mouse / trackpad hover opens within 160ms (well under 0.5s)
      act(() => {
        vi.advanceTimersByTime(700);
      });
      fireEvent.pointerEnter(wrapper);
      act(() => {
        vi.advanceTimersByTime(160);
      });
      const tip = getByRole("tooltip");
      expect(tip.textContent).toContain("Reset Board");
      expect(tip.textContent).toContain("Clear all moves and start fresh");

      // Leaving hides immediately
      fireEvent.pointerLeave(wrapper);
      expect(queryByRole("tooltip")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Stable finalized engine arrows", () => {
  const makeSnap = (overrides: Partial<EngineSnapshot>): EngineSnapshot => ({
    fen: START_FEN,
    depth: 12,
    seldepth: 16,
    nodes: 50000,
    nps: 1000000,
    hashfull: 10,
    isFinal: false,
    lines: [
      { multipv: 1, depth: 12, seldepth: 16, score: { type: "cp", value: 30 }, pvUci: ["e2e4"], pvSan: ["e4"] },
      { multipv: 2, depth: 12, seldepth: 16, score: { type: "cp", value: 25 }, pvUci: ["d2d4"], pvSan: ["d4"] },
      { multipv: 3, depth: 12, seldepth: 16, score: { type: "cp", value: 18 }, pvUci: ["g1f3"], pvSan: ["Nf3"] },
    ],
    ...overrides,
  });

  it("holds arrows hidden during intermediate depths and shows all 3 only once finalized", () => {
    const intermediate = makeSnap({ depth: 20, isFinal: false });
    expect(isSnapshotReadyForArrows(intermediate, START_FEN, 24, 3)).toBe(false);

    const finalized = makeSnap({ depth: 24, isFinal: true, bestMove: "e2e4" });
    expect(isSnapshotReadyForArrows(finalized, START_FEN, 24, 3)).toBe(true);

    const arrows = buildArrowsFromSnapshot(finalized);
    expect(arrows).toHaveLength(3);
    expect(arrows.map((a) => `${a.from}${a.to}:${a.color}`)).toEqual([
      "e2e4:#22c55e",
      "d2d4:#eab308",
      "g1f3:#111827",
    ]);
  });

  it("in infinite mode waits until all expected lines reach INFINITE_LOCK_DEPTH", () => {
    const shallow = makeSnap({ depth: INFINITE_LOCK_DEPTH - 1, isFinal: false });
    expect(isSnapshotReadyForArrows(shallow, START_FEN, null, 3)).toBe(false);

    const partialDeep = makeSnap({
      depth: INFINITE_LOCK_DEPTH,
      isFinal: false,
      lines: [
        { multipv: 1, depth: INFINITE_LOCK_DEPTH, seldepth: 30, score: { type: "cp", value: 30 }, pvUci: ["e2e4"], pvSan: ["e4"] },
        { multipv: 2, depth: INFINITE_LOCK_DEPTH - 1, seldepth: 29, score: { type: "cp", value: 25 }, pvUci: ["d2d4"], pvSan: ["d4"] },
        { multipv: 3, depth: INFINITE_LOCK_DEPTH - 1, seldepth: 28, score: { type: "cp", value: 18 }, pvUci: ["g1f3"], pvSan: ["Nf3"] },
      ],
    });
    expect(isSnapshotReadyForArrows(partialDeep, START_FEN, null, 3)).toBe(false);

    const allDeep = makeSnap({
      depth: INFINITE_LOCK_DEPTH,
      isFinal: false,
      lines: [
        { multipv: 1, depth: INFINITE_LOCK_DEPTH, seldepth: 30, score: { type: "cp", value: 30 }, pvUci: ["e2e4"], pvSan: ["e4"] },
        { multipv: 2, depth: INFINITE_LOCK_DEPTH, seldepth: 29, score: { type: "cp", value: 25 }, pvUci: ["d2d4"], pvSan: ["d4"] },
        { multipv: 3, depth: INFINITE_LOCK_DEPTH, seldepth: 28, score: { type: "cp", value: 18 }, pvUci: ["g1f3"], pvSan: ["Nf3"] },
      ],
    });
    expect(isSnapshotReadyForArrows(allDeep, START_FEN, null, 3)).toBe(true);
  });
});

describe("PlayEngineControls strength range", () => {
  it("starts engine strength slider at 2000 Elo instead of 1320 Elo", () => {
    const { container, getByText } = render(
      <PlayEngineControls
        active={false}
        userColor="w"
        elo={2000}
        engineThinking={false}
        engineReady={true}
        gameOver={null}
        onChangeUserColor={() => {}}
        onChangeElo={() => {}}
        onToggleActive={() => {}}
      />
    );
    const slider = container.querySelector('input[type="range"]') as HTMLInputElement;
    expect(slider).toBeTruthy();
    expect(slider.min).toBe("2000");
    expect(slider.max).toBe("3190");
    expect(getByText("2000 Elo")).toBeTruthy();
  });
});

describe("Castling gestures in ChessBoardPanel", () => {
  const castleFen = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1";
  const blackCastleFen = "r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R b KQkq - 0 1";

  it("allows castling by clicking King then own Rook (White O-O and O-O-O)", () => {
    const onMove = vi.fn(() => true);
    const { getByTestId } = render(
      <ChessBoardPanel
        fen={castleFen}
        flipped={false}
        theme="green"
        engineArrows={[]}
        onMove={onMove}
        interactive={true}
        soundEnabled={false}
      />
    );

    // Click White King e1 -> click White Rook h1 => kingside castle e1->g1
    fireEvent.click(getByTestId("sq-e1"));
    expect(getByTestId("legal-g1")).toBeTruthy();
    expect(getByTestId("legal-h1")).toBeTruthy();
    fireEvent.click(getByTestId("sq-h1"));
    expect(onMove).toHaveBeenCalledWith("e1", "g1", undefined);

    // Click White King e1 -> click White Rook a1 => queenside castle e1->c1
    onMove.mockClear();
    fireEvent.click(getByTestId("sq-e1"));
    expect(getByTestId("legal-a1")).toBeTruthy();
    fireEvent.click(getByTestId("sq-a1"));
    expect(onMove).toHaveBeenCalledWith("e1", "c1", undefined);
  });

  it("allows Black castling via King->Rook click and White castling via Rook->King drag", () => {
    const onMove = vi.fn(() => true);
    const { getByTestId, rerender } = render(
      <ChessBoardPanel
        fen={blackCastleFen}
        flipped={true}
        theme="green"
        engineArrows={[]}
        onMove={onMove}
        interactive={true}
        soundEnabled={false}
      />
    );

    fireEvent.click(getByTestId("sq-e8"));
    fireEvent.click(getByTestId("sq-h8"));
    expect(onMove).toHaveBeenCalledWith("e8", "g8", undefined);

    // Drag White rook h1 onto King e1 => kingside castle e1->g1
    onMove.mockClear();
    rerender(
      <ChessBoardPanel
        fen={castleFen}
        flipped={false}
        theme="green"
        engineArrows={[]}
        onMove={onMove}
        interactive={true}
        soundEnabled={false}
      />
    );
    fireEvent.drop(getByTestId("sq-e1"), {
      dataTransfer: { getData: () => "h1" },
    });
    expect(onMove).toHaveBeenCalledWith("e1", "g1", undefined);
  });
});

describe("Captured pieces & material advantage (Chess.com style)", () => {
  it("computes captured pieces and net material advantage accurately", () => {
    const start = getMaterialBalance(START_FEN);
    expect(start.white.captured).toEqual([]);
    expect(start.black.captured).toEqual([]);
    expect(start.white.advantage).toBe(0);
    expect(start.black.advantage).toBe(0);

    // Black is missing a Queen and a Pawn (White captured Q + P -> +10), White is missing a Rook (Black captured R -> -5) => White +5
    const midFen = "rnb1kbnr/ppppppp1/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1";
    const bal = getMaterialBalance(midFen);
    expect(bal.white.captured).toEqual(["q", "p"]);
    expect(bal.black.captured).toEqual(["r"]);
    expect(bal.white.advantage).toBe(5);
    expect(bal.black.advantage).toBe(0);
  });

  it("renders captured piece icons and +N badge in CapturedPiecesBar", () => {
    const { getByTestId, getByText } = render(
      <CapturedPiecesBar
        side="w"
        label="You (White)"
        captured={["q", "p", "p"]}
        advantage={11}
        isTurn={true}
      />
    );
    expect(getByText("You (White)")).toBeTruthy();
    expect(getByTestId("material-adv-w").textContent).toBe("+11");
  });
});
