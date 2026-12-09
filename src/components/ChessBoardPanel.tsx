"use client";

import React, { useEffect, useMemo, useState, useRef } from "react";
import { Chess, type Square } from "chess.js";
import type { Classification } from "@/lib/moveTree";
import { playChessSound } from "@/lib/sounds";

export type BoardTheme = "green" | "wood" | "slate" | "blue";

export interface BoardArrow {
  from: string;
  to: string;
  color: string;
  opacity?: number;
}

export interface ChessBoardPanelProps {
  fen: string;
  flipped: boolean;
  theme: BoardTheme;
  lastMove?: { from: string; to: string };
  classification?: Classification;
  engineArrows: BoardArrow[];
  onMove: (from: string, to: string, promotion?: string) => boolean;
  interactive: boolean;
  soundEnabled: boolean;
}

const THEMES: Record<BoardTheme, { light: string; dark: string; lastLight: string; lastDark: string }> = {
  green: { light: "#ebecd0", dark: "#739552", lastLight: "#f5f682", lastDark: "#b9ca43" },
  wood: { light: "#f0d9b5", dark: "#b58863", lastLight: "#f6e58d", lastDark: "#cfa949" },
  slate: { light: "#cbd5e1", dark: "#64748b", lastLight: "#fef08a", lastDark: "#a3a64e" },
  blue: { light: "#dee3e6", dark: "#8ca2ad", lastLight: "#c3e4f7", lastDark: "#79adc9" },
};

export const CLASSIFICATION_META: Record<
  Classification,
  { symbol: string; bg: string; label: string }
> = {
  brilliant: { symbol: "!!", bg: "#1baca6", label: "Brilliant" },
  great: { symbol: "!", bg: "#5c8bb0", label: "Great" },
  best: { symbol: "★", bg: "#81b64c", label: "Best" },
  excellent: { symbol: "✓", bg: "#96bc4b", label: "Excellent" },
  good: { symbol: "●", bg: "#7fa650", label: "Good" },
  book: { symbol: "📖", bg: "#a88865", label: "Book" },
  inaccuracy: { symbol: "?!", bg: "#f7c631", label: "Inaccuracy" },
  mistake: { symbol: "?", bg: "#e58f2a", label: "Mistake" },
  miss: { symbol: "✕", bg: "#e06c55", label: "Miss" },
  blunder: { symbol: "??", bg: "#ca3431", label: "Blunder" },
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

type VerboseMove = ReturnType<Chess["moves"]>[number] extends string
  ? never
  : { from: string; to: string; flags: string; captured?: string; promotion?: string };

/**
 * Resolves standard moves AND castling gestures:
 * - King -> 2 squares (e1->g1, e1->c1, e8->g8, e8->c8)
 * - King -> own castling Rook (e1->h1, e1->a1, e8->h8, e8->a8)
 * - Optional (drag): Rook -> own King (h1->e1, a1->e1, h8->e8, a8->e8)
 */
export function resolveMoveOrCastle(
  chess: Chess,
  from: string,
  to: string,
  allowRookToKing = false
): VerboseMove | null {
  const fromMoves = chess.moves({ square: from as Square, verbose: true }) as unknown as VerboseMove[];
  const direct = fromMoves.find((m) => m.to === to);
  if (direct) return direct;

  // King -> Rook castling gesture (Chess.com / Lichess convention)
  if (from === "e1" && to === "h1") {
    return fromMoves.find((m) => m.to === "g1" && m.flags.includes("k")) ?? null;
  }
  if (from === "e1" && to === "a1") {
    return fromMoves.find((m) => m.to === "c1" && m.flags.includes("q")) ?? null;
  }
  if (from === "e8" && to === "h8") {
    return fromMoves.find((m) => m.to === "g8" && m.flags.includes("k")) ?? null;
  }
  if (from === "e8" && to === "a8") {
    return fromMoves.find((m) => m.to === "c8" && m.flags.includes("q")) ?? null;
  }

  // Dragging castling Rook directly onto own King
  if (allowRookToKing) {
    const rookToKing: Record<string, { kingSq: string; targetSq: string; flag: string }> = {
      "h1:e1": { kingSq: "e1", targetSq: "g1", flag: "k" },
      "a1:e1": { kingSq: "e1", targetSq: "c1", flag: "q" },
      "h8:e8": { kingSq: "e8", targetSq: "g8", flag: "k" },
      "a8:e8": { kingSq: "e8", targetSq: "c8", flag: "q" },
    };
    const cfg = rookToKing[`${from}:${to}`];
    if (cfg) {
      const kingMoves = chess.moves({
        square: cfg.kingSq as Square,
        verbose: true,
      }) as unknown as VerboseMove[];
      return kingMoves.find((m) => m.to === cfg.targetSq && m.flags.includes(cfg.flag)) ?? null;
    }
  }

  return null;
}

function squareToCoords(sq: string, flipped: boolean): { x: number; y: number } {
  const f = sq.charCodeAt(0) - 97;
  const r = 8 - Number.parseInt(sq[1], 10);
  const col = flipped ? 7 - f : f;
  const row = flipped ? 7 - r : r;
  return { x: col * 100 + 50, y: row * 100 + 50 };
}

export function ChessBoardPanel({
  fen,
  flipped,
  theme,
  lastMove,
  classification,
  engineArrows,
  onMove,
  interactive,
  soundEnabled,
}: ChessBoardPanelProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string; color: "w" | "b" } | null>(null);
  const [userHighlights, setUserHighlights] = useState<Record<string, boolean>>({});
  const [userArrows, setUserArrows] = useState<BoardArrow[]>([]);
  const rightDragStart = useRef<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setDragFrom(null);
    setPendingPromo(null);
    setUserHighlights({});
    setUserArrows([]);
  }, [fen]);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    const map = new Map<string, { capture: boolean; promotion: boolean; castle?: boolean }>();
    if (!selected || !interactive) return map;
    try {
      const moves = chess.moves({ square: selected as Square, verbose: true });
      for (const m of moves) {
        map.set(m.to, {
          capture: Boolean(m.captured),
          promotion: Boolean(m.promotion),
        });
        // Also allow clicking own castling rook when King is selected
        if (m.flags.includes("k")) {
          const rookSq = m.from === "e1" ? "h1" : m.from === "e8" ? "h8" : null;
          if (rookSq) map.set(rookSq, { capture: false, promotion: false, castle: true });
        }
        if (m.flags.includes("q")) {
          const rookSq = m.from === "e1" ? "a1" : m.from === "e8" ? "a8" : null;
          if (rookSq) map.set(rookSq, { capture: false, promotion: false, castle: true });
        }
      }
    } catch {
      // ignore
    }
    return map;
  }, [chess, selected, interactive]);

  const checkedKingSq = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const b = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = b[r][c];
        if (p && p.type === "k" && p.color === turn) {
          return `${FILES[c]}${8 - r}`;
        }
      }
    }
    return null;
  }, [chess]);

  const palette = THEMES[theme] ?? THEMES.green;
  const displayRanks = flipped ? [...RANKS].reverse() : RANKS;
  const displayFiles = flipped ? [...FILES].reverse() : FILES;

  const attemptMove = (from: string, to: string, allowRookToKing = false) => {
    if (!interactive) return;
    const match = resolveMoveOrCastle(chess, from, to, allowRookToKing);
    if (!match) {
      setSelected(null);
      return;
    }
    if (match.promotion) {
      setPendingPromo({ from: match.from, to: match.to, color: chess.turn() });
      setSelected(null);
      return;
    }
    const ok = onMove(match.from, match.to, undefined);
    setSelected(null);
    if (ok && soundEnabled) {
      if (match.flags.includes("k") || match.flags.includes("q")) playChessSound("castle");
      else if (match.captured) playChessSound("capture");
      else playChessSound("move");
    }
  };

  const handleSquareClick = (sq: string) => {
    setUserHighlights({});
    setUserArrows([]);
    if (!interactive) return;

    if (selected && legalTargets.has(sq)) {
      attemptMove(selected, sq);
      return;
    }

    const piece = chess.get(sq as Square);
    if (piece && piece.color === chess.turn()) {
      setSelected(selected === sq ? null : sq);
    } else {
      setSelected(null);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => e.preventDefault();

  const handleRightDown = (sq: string, e: React.MouseEvent) => {
    if (e.button === 2) {
      rightDragStart.current = sq;
    }
  };

  const handleRightUp = (sq: string, e: React.MouseEvent) => {
    if (e.button !== 2 || !rightDragStart.current) return;
    const start = rightDragStart.current;
    rightDragStart.current = null;
    if (start === sq) {
      setUserHighlights((prev) => ({ ...prev, [sq]: !prev[sq] }));
    } else {
      setUserArrows((prev) => {
        const exists = prev.some((a) => a.from === start && a.to === sq);
        if (exists) return prev.filter((a) => !(a.from === start && a.to === sq));
        return [...prev, { from: start, to: sq, color: "#f97316", opacity: 0.85 }];
      });
    }
  };

  const allArrows = [...engineArrows, ...userArrows];

  return (
    <div
      className="relative aspect-square w-full select-none touch-none rounded-md overflow-hidden shadow-2xl border border-neutral-800"
      onContextMenu={handleContextMenu}
    >
      <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
        {displayRanks.map((rank, rIdx) =>
          displayFiles.map((file, fIdx) => {
            const sq = `${file}${rank}`;
            const isLight = (FILES.indexOf(file) + Number.parseInt(rank, 10)) % 2 === 1;
            const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq);
            const bg = isLast
              ? isLight
                ? palette.lastLight
                : palette.lastDark
              : isLight
                ? palette.light
                : palette.dark;

            const piece = chess.get(sq as Square);
            const pieceKey = piece ? `${piece.color}${piece.type.toUpperCase()}` : null;
            const targetInfo = legalTargets.get(sq);
            const isSelected = selected === sq;
            const isCheck = checkedKingSq === sq;
            const badge =
              classification && lastMove?.to === sq ? CLASSIFICATION_META[classification] : null;

            return (
              <div
                key={sq}
                data-square={sq}
                data-testid={`sq-${sq}`}
                onClick={() => handleSquareClick(sq)}
                onMouseDown={(e) => handleRightDown(sq, e)}
                onMouseUp={(e) => handleRightUp(sq, e)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const source = dragFrom || e.dataTransfer?.getData("text/plain");
                  if (source && source !== sq) attemptMove(source, sq, true);
                  setDragFrom(null);
                }}
                className="relative flex items-center justify-center cursor-pointer"
                style={{ backgroundColor: bg }}
              >
                {userHighlights[sq] && (
                  <div className="absolute inset-0 bg-red-500/45 pointer-events-none" />
                )}
                {isSelected && (
                  <div className="absolute inset-0 bg-yellow-300/45 pointer-events-none" />
                )}
                {isCheck && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        "radial-gradient(circle, rgba(239,68,68,0.85) 0%, rgba(239,68,68,0.2) 68%, transparent 100%)",
                    }}
                  />
                )}

                {/* Rank & file coordinates */}
                {fIdx === 0 && (
                  <span
                    className="absolute top-0.5 left-0.5 sm:left-1 text-[10px] sm:text-xs font-extrabold leading-none pointer-events-none"
                    style={{ color: isLight ? palette.dark : palette.light }}
                  >
                    {rank}
                  </span>
                )}
                {rIdx === 7 && (
                  <span
                    className="absolute bottom-0.5 right-0.5 sm:right-1 text-[10px] sm:text-xs font-extrabold leading-none pointer-events-none"
                    style={{ color: isLight ? palette.dark : palette.light }}
                  >
                    {file}
                  </span>
                )}

                {/* Piece */}
                {pieceKey && (
                  <img
                    src={`/pieces/neo/${pieceKey}.svg`}
                    alt={pieceKey}
                    draggable={interactive && piece?.color === chess.turn()}
                    onDragStart={(e) => {
                      e.dataTransfer?.setData("text/plain", sq);
                      setDragFrom(sq);
                      setSelected(sq);
                    }}
                    onDragEnd={() => setDragFrom(null)}
                    className="w-[88%] h-[88%] object-contain pointer-events-auto transition-transform duration-100 active:scale-105"
                  />
                )}

                {/* Legal target indicator */}
                {targetInfo && (
                  <div
                    data-testid={`legal-${sq}`}
                    className={`absolute pointer-events-none rounded-full ${
                      targetInfo.capture || targetInfo.castle
                        ? "inset-1 border-[5px] border-black/25"
                        : "w-[28%] h-[28%] bg-black/25"
                    }`}
                  />
                )}

                {/* Move classification badge */}
                {badge && (
                  <div
                    title={badge.label}
                    className="absolute -top-0.5 -right-0.5 sm:-top-1 sm:-right-1 z-20 min-w-[18px] h-[18px] sm:min-w-[22px] sm:h-[22px] px-1 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-black text-white shadow-md border border-white/80 pointer-events-none"
                    style={{ backgroundColor: badge.bg }}
                  >
                    {badge.symbol}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* SVG Arrows Overlay */}
      <svg
        viewBox="0 0 800 800"
        className="absolute inset-0 w-full h-full pointer-events-none z-10"
      >
        <defs>
          {allArrows.map((arrow, idx) => (
            <marker
              key={`ah-${idx}`}
              id={`arrowhead-${idx}`}
              markerWidth="4"
              markerHeight="4"
              refX="2.4"
              refY="2"
              orient="auto"
            >
              <polygon points="0 0, 4 2, 0 4" fill={arrow.color} />
            </marker>
          ))}
        </defs>
        {allArrows.map((arrow, idx) => {
          const p1 = squareToCoords(arrow.from, flipped);
          const p2 = squareToCoords(arrow.to, flipped);
          const dx = p2.x - p1.x;
          const dy = p2.y - p1.y;
          const len = Math.hypot(dx, dy) || 1;
          const ux = dx / len;
          const uy = dy / len;
          const startX = p1.x + ux * 16;
          const startY = p1.y + uy * 16;
          const endX = p2.x - ux * 22;
          const endY = p2.y - uy * 22;
          return (
            <line
              key={`arr-${idx}-${arrow.from}-${arrow.to}`}
              x1={startX}
              y1={startY}
              x2={endX}
              y2={endY}
              stroke={arrow.color}
              strokeWidth="15"
              strokeLinecap="round"
              strokeOpacity={arrow.opacity ?? 0.78}
              markerEnd={`url(#arrowhead-${idx})`}
            />
          );
        })}
      </svg>

      {/* Promotion Picker Overlay */}
      {pendingPromo && (
        <div className="absolute inset-0 z-30 bg-black/55 flex items-center justify-center">
          <div className="bg-neutral-900 border border-neutral-700 rounded-xl p-3 shadow-2xl flex gap-2">
            {(["q", "r", "b", "n"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  const ok = onMove(pendingPromo.from, pendingPromo.to, p);
                  setPendingPromo(null);
                  if (ok && soundEnabled) playChessSound("promote");
                }}
                className="w-12 h-12 sm:w-14 sm:h-14 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center transition"
              >
                <img
                  src={`/pieces/neo/${pendingPromo.color}${p.toUpperCase()}.svg`}
                  alt={p}
                  className="w-9 h-9 sm:w-11 sm:h-11"
                />
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingPromo(null)}
              className="px-2 text-xs text-neutral-400 hover:text-white"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
