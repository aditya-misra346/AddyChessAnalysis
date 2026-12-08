import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { EvalBar } from "@/components/EvalBar";
import { ChessBoardPanel } from "@/components/ChessBoardPanel";
import { EngineLinesPanel } from "@/components/EngineLinesPanel";
import { SiteFooter } from "@/components/SiteFooter";
import { Tooltip } from "@/components/Tooltip";
import { START_FEN } from "@/lib/moveTree";

describe("EvalBar", () => {
  it("renders positive cp, mate scores, and optional WDL percentages", () => {
    const { getByText, rerender } = render(
      <EvalBar
        score={{ type: "cp", value: 150 }}
        wdl={[480, 420, 100]}
        turn="w"
        flipped={false}
        showWdl={true}
      />
    );
    expect(getByText("+1.50")).toBeTruthy();
    expect(getByText(/48%/)).toBeTruthy();

    rerender(
      <EvalBar
        score={{ type: "cp", value: 1245 }}
        turn="w"
        flipped={false}
        showWdl={false}
      />
    );
    expect(getByText("+12")).toBeTruthy();

    rerender(
      <EvalBar
        score={{ type: "mate", value: 3 }}
        turn="w"
        flipped={true}
        showWdl={false}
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
  it("renders title and short usage context inside role=tooltip", () => {
    const { getByRole, getByText } = render(
      <Tooltip
        title="Reset Board"
        description="Clear all moves and start fresh from the opening position."
      >
        <button type="button">Reset</button>
      </Tooltip>
    );
    const tip = getByRole("tooltip");
    expect(tip.textContent).toContain("Reset Board");
    expect(tip.textContent).toContain("Clear all moves and start fresh");
    expect(getByText("Reset")).toBeTruthy();
  });
});
