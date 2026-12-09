"use client";

import React from "react";
import type { CapturedPieceType } from "@/lib/capturedPieces";

export interface CapturedPiecesBarProps {
  side: "w" | "b";
  label: string;
  captured: CapturedPieceType[];
  advantage: number;
  isTurn?: boolean;
}

export function CapturedPiecesBar({
  side,
  label,
  captured,
  advantage,
  isTurn = false,
}: CapturedPiecesBarProps) {
  // White's bar shows captured Black pieces ("b"), Black's bar shows captured White pieces ("w")
  const capturedColor = side === "w" ? "b" : "w";

  return (
    <div
      data-testid={`captured-bar-${side}`}
      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-neutral-900/90 border border-neutral-800/90 min-h-[34px] select-none"
    >
      <div className="flex items-center gap-2 min-w-0 shrink-0">
        <span
          className={`w-3.5 h-3.5 rounded-sm shrink-0 border ${
            side === "w"
              ? "bg-neutral-100 border-neutral-300"
              : "bg-neutral-800 border-neutral-500"
          }`}
          aria-hidden="true"
        />
        <span className="text-xs sm:text-sm font-extrabold text-neutral-100 truncate">
          {label}
        </span>
        {isTurn && (
          <span
            className="w-2 h-2 rounded-full bg-emerald-400 shrink-0"
            title="To move"
          />
        )}
      </div>

      <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
        {captured.length > 0 && (
          <div className="flex items-center" aria-label={`Captured pieces (${captured.length})`}>
            {captured.map((type, idx) => {
              const prevType = idx > 0 ? captured[idx - 1] : null;
              const isSameGroup = prevType === type;
              const pieceKey = `${capturedColor}${type.toUpperCase()}`;
              return (
                <img
                  key={`${pieceKey}-${idx}`}
                  src={`/pieces/neo/${pieceKey}.svg`}
                  alt={pieceKey}
                  className={`w-4 h-4 sm:w-[18px] sm:h-[18px] object-contain shrink-0 ${
                    idx === 0 ? "" : isSameGroup ? "-ml-1.5" : "ml-0.5"
                  } ${
                    capturedColor === "b"
                      ? "drop-shadow-[0_0_1.5px_rgba(255,255,255,0.65)]"
                      : ""
                  }`}
                />
              );
            })}
          </div>
        )}

        {advantage > 0 && (
          <span
            data-testid={`material-adv-${side}`}
            className="text-xs font-mono font-extrabold text-neutral-200 bg-neutral-800 border border-neutral-700 px-1.5 py-0.5 rounded leading-none shrink-0"
          >
            +{advantage}
          </span>
        )}
      </div>
    </div>
  );
}
