import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { EvalBar } from "@/components/EvalBar";
import { ChessBoardPanel } from "@/components/ChessBoardPanel";
import { SiteFooter } from "@/components/SiteFooter";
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
  it("renders 'Made by Aditya Misra' branding cleanly", () => {
    const { getByText } = render(<SiteFooter />);
    expect(getByText(/Made by Aditya Misra/i)).toBeTruthy();
  });
});
