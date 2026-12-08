import React from "react";

export function SiteFooter() {
  return (
    <footer className="w-full border-t border-neutral-800/90 bg-neutral-950/95 text-neutral-300 px-4 pt-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
      <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-sm">
        <div className="flex items-center gap-2 text-neutral-100 font-bold tracking-tight">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>Made by Aditya Misra</span>
        </div>
        <div className="text-xs font-semibold text-neutral-400 text-center sm:text-right">
          AddyChessAnalysis · Runs 100% locally on your device
        </div>
      </div>
    </footer>
  );
}
