import React from "react";

export function SiteFooter() {
  return (
    <footer className="w-full border-t border-neutral-800/90 bg-neutral-950/95 text-neutral-400 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-1.5 text-xs">
        <div className="flex items-center gap-2 text-neutral-200 font-semibold tracking-tight">
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>Made by Aditya Misra</span>
        </div>
        <div className="text-[11px] text-neutral-500 text-center sm:text-right">
          AddyChessAnalysis · Powered by Stockfish 19 WASM (GPL-3.0) · Runs 100% locally on your device
        </div>
      </div>
    </footer>
  );
}
