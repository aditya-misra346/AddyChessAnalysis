"use client";

import React from "react";
import { X, Trash2 } from "lucide-react";
import type { HardwarePresetName } from "@/lib/engineClient";
import type { BoardTheme } from "./ChessBoardPanel";

export interface SettingsDrawerProps {
  preset: HardwarePresetName;
  threads: number;
  maxCores: number;
  hashMb: number;
  multiPV: number;
  showWdl: boolean;
  showArrows: boolean;
  soundEnabled: boolean;
  boardTheme: BoardTheme;
  onSelectPreset: (p: HardwarePresetName) => void;
  onChangeThreads: (t: number) => void;
  onChangeHashMb: (mb: number) => void;
  onChangeMultiPV: (n: number) => void;
  onToggleWdl: () => void;
  onToggleArrows: () => void;
  onToggleSound: () => void;
  onChangeBoardTheme: (t: BoardTheme) => void;
  onClearNnueCache: () => void;
  onClose: () => void;
}

export function SettingsDrawer({
  preset,
  threads,
  maxCores,
  hashMb,
  multiPV,
  showWdl,
  showArrows,
  soundEnabled,
  boardTheme,
  onSelectPreset,
  onChangeThreads,
  onChangeHashMb,
  onChangeMultiPV,
  onToggleWdl,
  onToggleArrows,
  onToggleSound,
  onChangeBoardTheme,
  onClearNnueCache,
  onClose,
}: SettingsDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex justify-end">
      <div className="bg-neutral-900 border-l border-neutral-800 w-full max-w-sm h-full p-4 space-y-5 overflow-y-auto shadow-2xl text-sm font-semibold">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <h2 className="text-base font-extrabold text-neutral-100">Engine & Board Settings</h2>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Hardware Presets */}
        <div className="space-y-2">
          <div className="font-semibold text-neutral-300">Laptop Hardware Preset</div>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: "battery", label: "Battery" },
                { id: "balanced", label: "Balanced" },
                { id: "max", label: "Max Power" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectPreset(item.id)}
                className={`py-2 rounded font-semibold border transition ${
                  preset === item.id
                    ? "bg-emerald-600/25 border-emerald-500 text-emerald-300"
                    : "bg-neutral-800 border-neutral-700 text-neutral-300 hover:bg-neutral-700"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-neutral-300 mb-1">
              <span>CPU Threads</span>
              <span className="font-mono font-bold text-emerald-400">
                {threads} / {maxCores}
              </span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(1, maxCores)}
              value={threads}
              onChange={(e) => onChangeThreads(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div>
            <div className="flex justify-between text-neutral-300 mb-1">
              <span>Hash Table (RAM)</span>
              <span className="font-mono font-bold text-emerald-400">{hashMb} MB</span>
            </div>
            <select
              value={hashMb}
              onChange={(e) => onChangeHashMb(Number(e.target.value))}
              className="w-full bg-neutral-800 border border-neutral-700 rounded px-2.5 py-1.5 text-neutral-200"
            >
              {[32, 64, 128, 256, 512, 1024].map((mb) => (
                <option key={mb} value={mb}>
                  {mb} MB
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex justify-between text-neutral-300 mb-1">
              <span>MultiPV Engine Lines</span>
              <span className="font-mono font-bold text-emerald-400">{multiPV}</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={multiPV}
              onChange={(e) => onChangeMultiPV(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>
        </div>

        {/* Board Themes */}
        <div className="space-y-2">
          <div className="font-semibold text-neutral-300">Board Theme</div>
          <div className="grid grid-cols-4 gap-1.5">
            {(["green", "wood", "slate", "blue"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onChangeBoardTheme(t)}
                className={`py-1.5 rounded capitalize border font-medium ${
                  boardTheme === t
                    ? "bg-emerald-600/25 border-emerald-500 text-emerald-300"
                    : "bg-neutral-800 border-neutral-700 text-neutral-300"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-2 border-t border-neutral-800 pt-3">
          <label className="flex items-center justify-between cursor-pointer text-neutral-200">
            <span>Show WDL Win/Draw/Loss %</span>
            <input type="checkbox" checked={showWdl} onChange={onToggleWdl} />
          </label>
          <label className="flex items-center justify-between cursor-pointer text-neutral-200">
            <span>Show Engine Best-Move Arrows</span>
            <input type="checkbox" checked={showArrows} onChange={onToggleArrows} />
          </label>
          <label className="flex items-center justify-between cursor-pointer text-neutral-200">
            <span>Sound Effects</span>
            <input type="checkbox" checked={soundEnabled} onChange={onToggleSound} />
          </label>
        </div>

        {/* Cache Management */}
        <div className="border-t border-neutral-800 pt-3 space-y-2">
          <div className="text-neutral-400">
            Stockfish 19 NNUE (`nn-1a298aa575a0.nnue`, 94 MB) is cached offline in IndexedDB.
          </div>
          <button
            type="button"
            onClick={onClearNnueCache}
            className="w-full py-1.5 rounded bg-neutral-800 hover:bg-red-950/70 hover:text-red-300 text-neutral-300 inline-flex items-center justify-center gap-1.5 border border-neutral-700"
          >
            <Trash2 className="w-3.5 h-3.5" /> Clear Offline NNUE Cache
          </button>
        </div>
      </div>
    </div>
  );
}
