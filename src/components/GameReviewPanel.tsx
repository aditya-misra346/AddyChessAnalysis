"use client";

import React from "react";
import { Sparkles, X, RotateCcw } from "lucide-react";
import type { Classification } from "@/lib/moveTree";
import type { ReviewSummary } from "@/lib/gameReview";
import { CLASSIFICATION_META } from "./ChessBoardPanel";

export interface GameReviewPanelProps {
  engineReady: boolean;
  reviewRunning: boolean;
  reviewProgress: { done: number; total: number } | null;
  reviewDepth: number;
  summary: ReviewSummary | null;
  retryModeNodeId: string | null;
  retryFeedback: string | null;
  onChangeReviewDepth: (d: number) => void;
  onStartReview: () => void;
  onCancelReview: () => void;
  onStartRetryMistake: (nodeId: string) => void;
  onExitRetryMode: () => void;
}

const DISPLAY_ORDER: Classification[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "miss",
  "blunder",
];

export function GameReviewPanel({
  engineReady,
  reviewRunning,
  reviewProgress,
  reviewDepth,
  summary,
  retryModeNodeId,
  retryFeedback,
  onChangeReviewDepth,
  onStartReview,
  onCancelReview,
  onStartRetryMistake,
  onExitRetryMode,
}: GameReviewPanelProps) {
  return (
    <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-extrabold text-neutral-100">
          <Sparkles className="w-4 h-4 text-emerald-400" />
          Free Local Game Review
        </div>
        <select
          value={reviewDepth}
          onChange={(e) => onChangeReviewDepth(Number(e.target.value))}
          disabled={reviewRunning}
          className="bg-neutral-800 border border-neutral-700 rounded px-2.5 py-1 text-xs font-bold text-neutral-100"
        >
          <option value={14}>Fast (d14)</option>
          <option value={18}>Standard (d18)</option>
          <option value={22}>Deep (d22)</option>
        </select>
      </div>

      {reviewRunning ? (
        <div className="space-y-2">
          <div className="flex justify-between text-xs text-neutral-300">
            <span>
              Analyzing move {reviewProgress?.done ?? 0} / {reviewProgress?.total ?? 0}...
            </span>
            <button
              type="button"
              onClick={onCancelReview}
              className="text-red-400 hover:text-red-300 inline-flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </div>
          <div className="h-2 rounded-full bg-neutral-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-[width] duration-200"
              style={{
                width: `${
                  reviewProgress && reviewProgress.total > 0
                    ? Math.round((reviewProgress.done / reviewProgress.total) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onStartReview}
          disabled={!engineReady}
          className="w-full py-2.5 rounded-md bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-extrabold transition"
        >
          Run Full Game Review (AddyIntelligence)
        </button>
      )}

      {/* Retry Mistake Drill Banner */}
      {retryModeNodeId && (
        <div className="p-2.5 rounded-md bg-amber-950/50 border border-amber-600/50 text-xs space-y-1.5">
          <div className="flex items-center justify-between text-amber-200 font-semibold">
            <span>Retry Mistake Mode — find a better move!</span>
            <button
              type="button"
              onClick={onExitRetryMode}
              className="text-amber-300 hover:text-white text-[11px]"
            >
              Exit
            </button>
          </div>
          {retryFeedback && <div className="text-neutral-200">{retryFeedback}</div>}
        </div>
      )}

      {/* Accuracy & Classification Summary */}
      {summary && (
        <div className="space-y-2.5 pt-1 border-t border-neutral-800">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-md bg-neutral-100 text-neutral-900 p-2.5 text-center">
              <div className="text-xs uppercase tracking-wider font-extrabold text-neutral-700">
                White Accuracy
              </div>
              <div className="text-xl font-black font-mono">{summary.whiteAccuracy.toFixed(1)}%</div>
            </div>
            <div className="rounded-md bg-neutral-800 text-neutral-100 p-2.5 text-center border border-neutral-700">
              <div className="text-xs uppercase tracking-wider font-extrabold text-neutral-300">
                Black Accuracy
              </div>
              <div className="text-xl font-black font-mono">{summary.blackAccuracy.toFixed(1)}%</div>
            </div>
          </div>

          <div className="space-y-1">
            {DISPLAY_ORDER.map((cls) => {
              const w = summary.whiteCounts[cls];
              const b = summary.blackCounts[cls];
              if (w === 0 && b === 0) return null;
              const meta = CLASSIFICATION_META[cls];
              return (
                <div
                  key={cls}
                  className="grid grid-cols-[1fr_auto_1fr] items-center text-sm font-bold px-2 py-1 rounded bg-neutral-950/40"
                >
                  <span className="font-mono font-bold text-neutral-200">{w}</span>
                  <span className="inline-flex items-center gap-1.5 text-neutral-300">
                    <span
                      className="w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-bold text-white"
                      style={{ backgroundColor: meta.bg }}
                    >
                      {meta.symbol}
                    </span>
                    {meta.label}
                  </span>
                  <span className="font-mono font-bold text-neutral-200 text-right">{b}</span>
                </div>
              );
            })}
          </div>

          {summary.mistakeNodeIds.length > 0 && !retryModeNodeId && (
            <button
              type="button"
              onClick={() => onStartRetryMistake(summary.mistakeNodeIds[0])}
              className="w-full py-1.5 rounded bg-amber-600/80 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Retry Mistakes ({summary.mistakeNodeIds.length})
            </button>
          )}
        </div>
      )}
    </div>
  );
}
