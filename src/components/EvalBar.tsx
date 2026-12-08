"use client";

import React from "react";
import { evalBarPercentWhite, formatEvalScore, type EvalScore } from "@/lib/wdl";

export interface EvalBarProps {
  score: EvalScore | null;
  wdl?: [number, number, number];
  turn: "w" | "b";
  flipped: boolean;
  showWdl: boolean;
}

export function EvalBar({ score, wdl, turn, flipped, showWdl }: EvalBarProps) {
  const whitePct = evalBarPercentWhite(score, wdl, turn);
  const label = formatEvalScore(score);
  const whiteAhead = whitePct >= 50;

  // Convert side-to-move WDL permille to White's [win%, draw%, loss%]
  let wdlPct: { w: number; d: number; l: number } | null = null;
  if (wdl && wdl.length === 3) {
    const [a, d, b] = wdl;
    const sum = Math.max(1, a + d + b);
    const whiteWin = Math.round(((turn === "w" ? a : b) / sum) * 100);
    const draw = Math.round((d / sum) * 100);
    const blackWin = Math.max(0, 100 - whiteWin - draw);
    wdlPct = { w: whiteWin, d: draw, l: blackWin };
  }

  // Bottom portion of the vertical bar represents White when !flipped, Black when flipped
  const bottomPct = flipped ? 100 - whitePct : whitePct;
  const bottomIsWhite = !flipped;
  const scoreAtBottom = flipped ? !whiteAhead : whiteAhead;

  return (
    <div className="flex flex-col items-center select-none h-full shrink-0" data-testid="eval-bar">
      <div
        className="relative w-6 sm:w-8 lg:w-9 flex-1 min-h-0 rounded-md overflow-hidden border border-neutral-700/80 shadow-inner"
        style={{ backgroundColor: bottomIsWhite ? "#2b2926" : "#f1f0ea" }}
        title={
          wdlPct
            ? `Eval ${label} | White ${wdlPct.w}% / Draw ${wdlPct.d}% / Black ${wdlPct.l}%`
            : `Eval ${label}`
        }
      >
        <div
          className="absolute inset-x-0 bottom-0 transition-[height] duration-300 ease-out"
          style={{
            height: `${bottomPct}%`,
            backgroundColor: bottomIsWhite ? "#f1f0ea" : "#2b2926",
          }}
        />
        {/* Midline 50% marker */}
        <div className="absolute inset-x-0 top-1/2 h-px bg-amber-500/50 pointer-events-none" />

        <span
          className={`absolute inset-x-0 text-center text-[10px] sm:text-xs font-black tracking-tight px-0.5 leading-none pointer-events-none ${
            scoreAtBottom ? "bottom-1.5" : "top-1.5"
          } ${
            (scoreAtBottom && bottomIsWhite) || (!scoreAtBottom && !bottomIsWhite)
              ? "text-neutral-900"
              : "text-neutral-100"
          }`}
        >
          {label}
        </span>
      </div>

      {showWdl && wdlPct && (
        <div className="mt-1.5 w-10 text-[11px] leading-tight text-center text-neutral-300 font-mono font-bold">
          <div className="text-neutral-100">{wdlPct.w}%</div>
          <div>{wdlPct.d}%</div>
          <div className="text-neutral-400">{wdlPct.l}%</div>
        </div>
      )}
    </div>
  );
}
