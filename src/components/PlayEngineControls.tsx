"use client";

import React from "react";
import { Swords, Square, Trophy } from "lucide-react";
import type { GameOverInfo } from "@/lib/gameStatus";

export interface PlayEngineControlsProps {
  active: boolean;
  userColor: "w" | "b";
  elo: number | null; // null = Max Stockfish 19 Strength
  engineThinking: boolean;
  engineReady: boolean;
  gameOver: GameOverInfo | null;
  onChangeUserColor: (c: "w" | "b") => void;
  onChangeElo: (elo: number | null) => void;
  onToggleActive: () => void;
}

export function PlayEngineControls({
  active,
  userColor,
  elo,
  engineThinking,
  engineReady,
  gameOver,
  onChangeUserColor,
  onChangeElo,
  onToggleActive,
}: PlayEngineControlsProps) {
  return (
    <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg p-3.5 space-y-3 text-sm font-semibold">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-extrabold text-neutral-100">
          <Swords className="w-4 h-4 text-amber-400" />
          Play vs AddyIntelligence from Here
        </div>
        {engineThinking && <span className="text-xs font-bold text-amber-300 animate-pulse">Thinking...</span>}
      </div>

      {gameOver && (
        <div
          className={`rounded-md p-2.5 border flex items-start gap-2 ${
            gameOver.tone === "win"
              ? "bg-emerald-950/60 border-emerald-500/50 text-emerald-200"
              : gameOver.tone === "loss"
                ? "bg-red-950/60 border-red-500/50 text-red-200"
                : "bg-amber-950/60 border-amber-500/50 text-amber-200"
          }`}
        >
          <Trophy className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">{gameOver.title}</div>
            <div className="text-[11px] opacity-90">{gameOver.subtitle}</div>
          </div>
        </div>
      )}

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onChangeUserColor("w")}
          className={`flex-1 py-1.5 rounded font-semibold ${
            userColor === "w" ? "bg-neutral-100 text-neutral-900" : "bg-neutral-800 text-neutral-400"
          }`}
        >
          Play as White
        </button>
        <button
          type="button"
          onClick={() => onChangeUserColor("b")}
          className={`flex-1 py-1.5 rounded font-semibold ${
            userColor === "b" ? "bg-neutral-700 text-white border border-neutral-500" : "bg-neutral-800 text-neutral-400"
          }`}
        >
          Play as Black
        </button>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-neutral-300">
          <span>Engine Strength</span>
          <span className="font-mono font-bold text-emerald-400">
            {elo === null ? "Max (~3600 Elo)" : `${elo} Elo`}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min={2000}
            max={3190}
            step={50}
            value={elo ?? 3190}
            disabled={elo === null}
            onChange={(e) => onChangeElo(Number(e.target.value))}
            className="flex-1 accent-emerald-500"
          />
          <label className="inline-flex items-center gap-1 text-[11px] text-neutral-300 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={elo === null}
              onChange={(e) => onChangeElo(e.target.checked ? null : 2000)}
            />
            Max
          </label>
        </div>
      </div>

      <button
        type="button"
        onClick={onToggleActive}
        disabled={!engineReady}
        className={`w-full py-2.5 rounded font-extrabold text-sm inline-flex items-center justify-center gap-1.5 transition disabled:opacity-40 ${
          active
            ? "bg-red-600/85 hover:bg-red-600 text-white"
            : "bg-amber-600 hover:bg-amber-500 text-white"
        }`}
      >
        {active ? (
          <>
            <Square className="w-3.5 h-3.5" /> Stop Playing & Return to Analysis
          </>
        ) : (
          <>
            <Swords className="w-3.5 h-3.5" /> Start Playing from Current Board
          </>
        )}
      </button>
    </div>
  );
}
