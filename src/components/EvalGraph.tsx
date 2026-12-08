"use client";

import React from "react";
import { getMainlineIds, type MoveTree } from "@/lib/moveTree";
import { evalBarPercentWhite } from "@/lib/wdl";

export interface EvalGraphProps {
  tree: MoveTree;
  onSelectNode: (id: string) => void;
}

export function EvalGraph({ tree, onSelectNode }: EvalGraphProps) {
  const ids = getMainlineIds(tree);
  const points = ids.map((id, idx) => {
    const node = tree.nodes[id];
    const turn: "w" | "b" = node.fen.split(" ")[1] === "b" ? "b" : "w";
    const pct = node.evalScore ? evalBarPercentWhite(node.evalScore, node.wdl, turn) : 50;
    return { id, idx, pct, hasEval: Boolean(node.evalScore) };
  });

  const hasAnyEval = points.some((p) => p.hasEval);
  if (!hasAnyEval || points.length < 2) {
    return (
      <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg p-3 text-xs font-semibold text-neutral-400 text-center">
        Run Game Review or step through moves to populate the Evaluation Graph.
      </div>
    );
  }

  const width = 320;
  const height = 84;
  const xFor = (i: number) => (i / Math.max(1, points.length - 1)) * width;
  const yFor = (pct: number) => height - (pct / 100) * height;

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${xFor(i).toFixed(1)},${yFor(p.pct).toFixed(1)}`)
    .join(" ");
  const fillPath = `${linePath} L${width},${height} L0,${height} Z`;

  const currentIdx = ids.indexOf(tree.currentId);

  return (
    <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg p-2">
      <div className="flex justify-between items-center text-xs font-bold text-neutral-300 mb-1.5 px-1">
        <span>Evaluation Graph</span>
        <span className="font-semibold text-neutral-400">Click any move to jump</span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-20 rounded bg-neutral-950 cursor-pointer"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const idx = Math.round(ratio * (points.length - 1));
          const target = points[idx];
          if (target) onSelectNode(target.id);
        }}
      >
        <path d={fillPath} fill="rgba(241, 240, 234, 0.28)" />
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#525252" strokeDasharray="3,3" strokeWidth="1" />
        <path d={linePath} fill="none" stroke="#f5f5f4" strokeWidth="1.8" />
        {currentIdx >= 0 && (
          <g>
            <line
              x1={xFor(currentIdx)}
              y1="0"
              x2={xFor(currentIdx)}
              y2={height}
              stroke="#22c55e"
              strokeWidth="1.5"
            />
            <circle
              cx={xFor(currentIdx)}
              cy={yFor(points[currentIdx].pct)}
              r="3.5"
              fill="#22c55e"
              stroke="#ffffff"
              strokeWidth="1"
            />
          </g>
        )}
      </svg>
    </div>
  );
}
