"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { X, Copy, Check, Upload } from "lucide-react";
import { importPgn, START_FEN } from "@/lib/moveTree";

export interface ImportExportModalProps {
  currentFen: string;
  currentPgn: string;
  onImportPgn: (pgn: string) => void;
  onImportFen: (fen: string) => void;
  onClose: () => void;
}

export function ImportExportModal({
  currentFen,
  currentPgn,
  onImportPgn,
  onImportFen,
  onClose,
}: ImportExportModalProps) {
  const [pgnInput, setPgnInput] = useState("");
  const [fenInput, setFenInput] = useState(currentFen);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"fen" | "pgn" | null>(null);

  const copyText = async (text: string, which: "fen" | "pgn") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleLoadPgn = () => {
    const text = pgnInput.trim();
    if (!text) return;
    const parsed = importPgn(text);
    const hasMoves = parsed.nodes[parsed.rootId].children.length > 0;
    const hasCustomFen = parsed.nodes[parsed.rootId].fen !== START_FEN;
    if (!hasMoves && !hasCustomFen) {
      setError("Could not parse any valid chess moves or FEN from the pasted PGN.");
      return;
    }
    setError(null);
    onImportPgn(text);
    onClose();
  };

  const handleLoadFen = () => {
    try {
      const c = new Chess(fenInput.trim());
      onImportFen(c.fen());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Invalid FEN string");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="bg-neutral-900 border border-neutral-700 rounded-xl max-w-xl w-full p-4 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto text-sm font-semibold">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-neutral-100">Import / Export PGN & FEN</h2>
          <button type="button" onClick={onClose} className="text-neutral-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Copy Current FEN / PGN */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-300">
            <span className="font-semibold">Current FEN</span>
            <button
              type="button"
              onClick={() => copyText(currentFen, "fen")}
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
            >
              {copied === "fen" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === "fen" ? "Copied" : "Copy FEN"}
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={fenInput}
              onChange={(e) => setFenInput(e.target.value)}
              className="flex-1 bg-neutral-950 border border-neutral-800 rounded px-2.5 py-1.5 text-xs font-mono text-neutral-200"
            />
            <button
              type="button"
              onClick={handleLoadFen}
              className="px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-xs font-semibold text-neutral-100"
            >
              Load FEN
            </button>
          </div>
        </div>

        {/* Paste or Drop PGN */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-neutral-300">
            <span className="font-semibold">Load PGN (Chess.com / Lichess / Annotated)</span>
            <label className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              Upload .pgn
              <input
                type="file"
                accept=".pgn,text/plain"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (f) setPgnInput(await f.text());
                }}
              />
            </label>
          </div>
          <textarea
            rows={5}
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            placeholder="Paste PGN here (e.g. 1. e4 e5 2. Nf3 Nc6 3. Bb5 a6)..."
            className="w-full bg-neutral-950 border border-neutral-800 rounded p-2.5 text-xs font-mono text-neutral-200"
          />
          <button
            type="button"
            onClick={handleLoadPgn}
            disabled={!pgnInput.trim()}
            className="w-full py-2 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold"
          >
            Import PGN into Analysis Board
          </button>
        </div>

        {/* Export PGN */}
        <div className="space-y-1.5 pt-2 border-t border-neutral-800">
          <div className="flex items-center justify-between text-xs text-neutral-300">
            <span className="font-semibold">Export Current PGN (with annotations)</span>
            <button
              type="button"
              onClick={() => copyText(currentPgn, "pgn")}
              className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
            >
              {copied === "pgn" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied === "pgn" ? "Copied" : "Copy PGN"}
            </button>
          </div>
          <textarea
            readOnly
            rows={3}
            value={currentPgn}
            className="w-full bg-neutral-950 border border-neutral-800 rounded p-2 text-[11px] font-mono text-neutral-400"
          />
        </div>

        {error && <div className="text-xs text-red-400">{error}</div>}
      </div>
    </div>
  );
}
