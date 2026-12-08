"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { X, RotateCcw, Trash2, Check } from "lucide-react";
import { START_FEN } from "@/lib/moveTree";

export interface BoardEditorModalProps {
  initialFen: string;
  onApplyFen: (fen: string) => void;
  onClose: () => void;
}

const PALETTE = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"] as const;
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

function fenToGrid(fen: string): (string | null)[][] {
  const rows = (fen.split(" ")[0] || "").split("/");
  const grid: (string | null)[][] = [];
  for (let r = 0; r < 8; r++) {
    const row: (string | null)[] = [];
    for (const ch of rows[r] || "8") {
      if (/[1-8]/.test(ch)) {
        for (let k = 0; k < Number(ch); k++) row.push(null);
      } else {
        const color = ch === ch.toUpperCase() ? "w" : "b";
        row.push(`${color}${ch.toUpperCase()}`);
      }
    }
    while (row.length < 8) row.push(null);
    grid.push(row.slice(0, 8));
  }
  return grid;
}

function gridToFen(
  grid: (string | null)[][],
  turn: "w" | "b",
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean }
): string {
  const placement = grid
    .map((row) => {
      let s = "";
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            s += empty;
            empty = 0;
          }
          const letter = cell[0] === "w" ? cell[1].toUpperCase() : cell[1].toLowerCase();
          s += letter;
        }
      }
      if (empty > 0) s += empty;
      return s;
    })
    .join("/");

  const cStr =
    `${castling.K ? "K" : ""}${castling.Q ? "Q" : ""}${castling.k ? "k" : ""}${castling.q ? "q" : ""}` ||
    "-";
  return `${placement} ${turn} ${cStr} - 0 1`;
}

export function BoardEditorModal({ initialFen, onApplyFen, onClose }: BoardEditorModalProps) {
  const parts = initialFen.split(" ");
  const [grid, setGrid] = useState<(string | null)[][]>(() => fenToGrid(initialFen));
  const [selectedBrush, setSelectedBrush] = useState<string | "erase">("wQ");
  const [turn, setTurn] = useState<"w" | "b">(parts[1] === "b" ? "b" : "w");
  const [castling, setCastling] = useState({
    K: (parts[2] || "").includes("K"),
    Q: (parts[2] || "").includes("Q"),
    k: (parts[2] || "").includes("k"),
    q: (parts[2] || "").includes("q"),
  });
  const [error, setError] = useState<string | null>(null);

  const builtFen = gridToFen(grid, turn, castling);

  const toggleSquare = (r: number, c: number) => {
    setError(null);
    setGrid((prev) =>
      prev.map((row, rIdx) =>
        row.map((cell, cIdx) => {
          if (rIdx !== r || cIdx !== c) return cell;
          if (selectedBrush === "erase") return null;
          return cell === selectedBrush ? null : selectedBrush;
        })
      )
    );
  };

  const handleApply = () => {
    try {
      const check = new Chess(builtFen);
      onApplyFen(check.fen());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid chess position (ensure both kings exist).");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl max-w-2xl w-full p-4 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto text-sm font-semibold">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-neutral-100">Board Editor (Custom Position)</h2>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-[1fr_210px] gap-4">
          {/* Interactive Editor Grid */}
          <div className="aspect-square w-full max-w-[360px] mx-auto grid grid-cols-8 grid-rows-8 rounded overflow-hidden border border-neutral-700">
            {RANKS.map((_, r) =>
              FILES.map((__, c) => {
                const isLight = (r + c) % 2 === 0;
                const cell = grid[r][c];
                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    onClick={() => toggleSquare(r, c)}
                    className="flex items-center justify-center"
                    style={{ backgroundColor: isLight ? "#ebecd0" : "#739552" }}
                  >
                    {cell && (
                      <img src={`/pieces/neo/${cell}.svg`} alt={cell} className="w-[86%] h-[86%]" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Piece Palette & Controls */}
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1.5">
              {PALETTE.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setSelectedBrush(p)}
                  className={`p-1 rounded border flex items-center justify-center ${
                    selectedBrush === p
                      ? "bg-emerald-600/30 border-emerald-400"
                      : "bg-neutral-800 border-neutral-700 hover:bg-neutral-700"
                  }`}
                >
                  <img src={`/pieces/neo/${p}.svg`} alt={p} className="w-8 h-8" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setSelectedBrush("erase")}
                className={`col-span-4 py-1.5 rounded border text-xs font-medium flex items-center justify-center gap-1 ${
                  selectedBrush === "erase"
                    ? "bg-red-600/30 border-red-400 text-red-200"
                    : "bg-neutral-800 border-neutral-700 text-neutral-300"
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" /> Eraser (click square to clear)
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setTurn("w")}
                  className={`flex-1 py-1 rounded font-semibold ${
                    turn === "w" ? "bg-neutral-100 text-neutral-900" : "bg-neutral-800 text-neutral-400"
                  }`}
                >
                  White to move
                </button>
                <button
                  type="button"
                  onClick={() => setTurn("b")}
                  className={`flex-1 py-1 rounded font-semibold ${
                    turn === "b" ? "bg-neutral-700 text-white border border-neutral-500" : "bg-neutral-800 text-neutral-400"
                  }`}
                >
                  Black to move
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1 text-[11px] text-neutral-300">
                {(["K", "Q", "k", "q"] as const).map((flag) => (
                  <label key={flag} className="flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={castling[flag]}
                      onChange={(e) => setCastling((prev) => ({ ...prev, [flag]: e.target.checked }))}
                    />
                    {flag === "K" ? "W O-O" : flag === "Q" ? "W O-O-O" : flag === "k" ? "B O-O" : "B O-O-O"}
                  </label>
                ))}
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setGrid(fenToGrid(START_FEN));
                    setTurn("w");
                    setCastling({ K: true, Q: true, k: true, q: true });
                  }}
                  className="flex-1 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 inline-flex items-center justify-center gap-1"
                >
                  <RotateCcw className="w-3 h-3" /> Start
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGrid(fenToGrid("4k3/8/8/8/8/8/8/4K3 w - - 0 1"));
                    setCastling({ K: false, Q: false, k: false, q: false });
                  }}
                  className="flex-1 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200"
                >
                  Clear (Kings)
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="text-[11px] font-mono bg-neutral-950 border border-neutral-800 rounded p-2 text-neutral-400 truncate">
          {builtFen}
        </div>
        {error && <div className="text-xs text-red-400">{error}</div>}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-neutral-800 text-neutral-300 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-4 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1"
          >
            <Check className="w-3.5 h-3.5" /> Load Position
          </button>
        </div>
      </div>
    </div>
  );
}
