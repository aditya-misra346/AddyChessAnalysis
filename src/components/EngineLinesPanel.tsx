"use client";

import React from "react";
import { Pause, Play, Infinity as InfinityIcon, Upload, Cpu, AlertTriangle } from "lucide-react";
import type { EngineSnapshot, EngineVariant } from "@/lib/engineClient";
import { formatEvalScore } from "@/lib/wdl";

export interface EngineLinesPanelProps {
  status: "loading" | "ready" | "error";
  progressPct: number;
  progressStage: string;
  errorMessage: string | null;
  crossOriginIsolated: boolean;
  variant: EngineVariant;
  snapshot: EngineSnapshot | null;
  paused: boolean;
  infiniteMode: boolean;
  depthCap: number | null;
  onTogglePause: () => void;
  onToggleInfinite: () => void;
  onClickPvMove: (pvUci: string[], moveIndex: number) => void;
  onHoverPvMove: (pvUci: string[] | null, moveIndex: number) => void;
  onRetryInit: () => void;
  onUploadCustomNnue: (file: File) => void;
}

function formatNps(nps: number): string {
  if (!nps) return "0 kN/s";
  if (nps >= 1_000_000) return `${(nps / 1_000_000).toFixed(2)} MN/s`;
  return `${Math.round(nps / 1000)} kN/s`;
}

export function EngineLinesPanel({
  status,
  progressPct,
  progressStage,
  errorMessage,
  crossOriginIsolated,
  variant,
  snapshot,
  paused,
  infiniteMode,
  depthCap,
  onTogglePause,
  onToggleInfinite,
  onClickPvMove,
  onHoverPvMove,
  onRetryInit,
  onUploadCustomNnue,
}: EngineLinesPanelProps) {
  return (
    <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg overflow-hidden">
      {/* Header Bar */}
      <div className="flex items-center justify-between px-3 py-2 bg-neutral-950/70 border-b border-neutral-800 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="truncate">
            <span className="text-sm font-extrabold text-neutral-100">Stockfish 19</span>
            <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
              {variant === "relaxed" ? "WASM Relaxed-SIMD" : "WASM SIMD128"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {snapshot && status === "ready" && (
            <span className="text-xs font-mono font-bold text-neutral-300">
              d{snapshot.depth}
              <span className="hidden sm:inline">/{snapshot.seldepth}</span> · {formatNps(snapshot.nps)}
            </span>
          )}
          <button
            type="button"
            onClick={onToggleInfinite}
            disabled={status !== "ready"}
            title={infiniteMode ? "Switch to depth cap" : "Go Deeper (Infinite Search)"}
            className={`p-1.5 rounded text-xs transition ${
              infiniteMode
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "bg-neutral-800 text-neutral-400 hover:text-neutral-100"
            }`}
          >
            <InfinityIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            disabled={status !== "ready"}
            title="Pause / Resume Engine (Space)"
            className="p-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 transition"
          >
            {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Cross-Origin Isolation Warning */}
      {!crossOriginIsolated && (
        <div className="p-3 bg-amber-950/60 border-b border-amber-700/60 text-xs text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
          <div>
            <strong>Cross-Origin Isolation (SharedArrayBuffer) is inactive.</strong> Stockfish 19
            multi-threaded WASM requires opening this site directly in Chrome, Edge, Brave, Firefox,
            or Safari on macOS / Windows 11 (not inside an embedded WebView).
          </div>
        </div>
      )}

      {/* Loading Progress */}
      {status === "loading" && (
        <div className="p-3 space-y-2">
          <div className="flex justify-between text-xs text-neutral-300">
            <span className="truncate">{progressStage}</span>
            <span className="font-mono text-emerald-400">{progressPct}%</span>
          </div>
          <div className="h-2 rounded-full bg-neutral-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-200"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      )}

      {/* Error + Retry + Manual Local NNUE Upload Fallback */}
      {status === "error" && (
        <div className="p-3 space-y-2 text-xs text-red-300 bg-red-950/30">
          <div>{errorMessage || "Failed to start Stockfish 19 engine."}</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onRetryInit}
              className="px-2.5 py-1 rounded bg-red-600/80 hover:bg-red-600 text-white font-medium"
            >
              Retry Download
            </button>
            <label className="px-2.5 py-1 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 cursor-pointer inline-flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5" />
              Load Local .nnue File
              <input
                type="file"
                accept=".nnue"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onUploadCustomNnue(file);
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* MultiPV Lines */}
      {status === "ready" && (
        <div className="divide-y divide-neutral-800/80 min-h-[96px]">
          {paused && (
            <div className="px-3 py-1.5 text-[11px] text-amber-300 bg-amber-950/30">
              Engine paused (press Space to resume)
            </div>
          )}
          {!paused && (!snapshot || snapshot.lines.length === 0) && (
            <div className="px-3 py-4 text-xs text-neutral-500">Calculating Stockfish 19 lines...</div>
          )}
          {snapshot?.lines.map((line, lineIdx) => {
            const scoreStr = formatEvalScore(line.score);
            const positive =
              line.score.type === "mate" ? line.score.value > 0 : line.score.value >= 0;
            const arrowColors = ["#22c55e", "#eab308", "#111827"];
            const dotColor = arrowColors[lineIdx];
            return (
              <div
                key={line.multipv}
                className="flex items-baseline gap-2 px-3 py-2 text-sm hover:bg-neutral-800/60 transition"
                onMouseLeave={() => onHoverPvMove(null, -1)}
              >
                {dotColor && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full shrink-0 self-center ${
                      lineIdx === 2 ? "ring-1 ring-neutral-400" : ""
                    }`}
                    style={{ backgroundColor: dotColor }}
                    title={
                      lineIdx === 0
                        ? "Green arrow: #1 Best move"
                        : lineIdx === 1
                          ? "Yellow arrow: #2 Second best move"
                          : "Black arrow: #3 Third best move"
                    }
                  />
                )}
                <span
                  className={`shrink-0 w-14 text-center py-0.5 rounded font-mono font-extrabold text-xs ${
                    positive
                      ? "bg-neutral-100 text-neutral-900"
                      : "bg-neutral-800 text-neutral-100 border border-neutral-700"
                  }`}
                >
                  {scoreStr}
                </span>
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 font-mono font-semibold text-neutral-100 leading-relaxed min-w-0">
                  {line.pvSan.slice(0, 10).map((san, idx) => (
                    <button
                      key={`${line.multipv}-${idx}`}
                      type="button"
                      onClick={() => onClickPvMove(line.pvUci, idx)}
                      onMouseEnter={() => onHoverPvMove(line.pvUci, idx)}
                      className="hover:text-emerald-400 hover:underline cursor-pointer"
                    >
                      {san}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {snapshot && (
            <div className="px-3 py-1.5 bg-neutral-950/40 flex justify-between text-xs font-mono font-semibold text-neutral-400">
              <span>
                Depth {snapshot.depth}
                {!infiniteMode && depthCap ? ` / cap ${depthCap}` : " (∞)"}
              </span>
              <span>
                {(snapshot.nodes / 1000).toFixed(0)}k nodes · hash {(snapshot.hashfull / 10).toFixed(1)}%
              </span>
            </div>
          )}

          {/* Arrow Color Legend */}
          <div
            className="px-3 py-2 bg-neutral-950/60 border-t border-neutral-800/80 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs font-semibold text-neutral-300"
            data-testid="arrow-color-legend"
          >
            <span className="font-bold text-neutral-100">Arrows:</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e]" />
              Green = Best (#1)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#eab308]" />
              Yellow = 2nd Best (#2)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#111827] ring-1 ring-neutral-400" />
              Black = 3rd Best (#3)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f97316]" />
              Orange = Your arrow
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
