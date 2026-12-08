"use client";

import React from "react";
import {
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  ChevronLast,
  ArrowUpCircle,
  Trash2,
  BookOpen,
} from "lucide-react";
import { getMainlineIds, type MoveNode, type MoveTree } from "@/lib/moveTree";
import { CLASSIFICATION_META } from "./ChessBoardPanel";
import type { OpeningInfo } from "@/lib/ecoBook";
import { Tooltip } from "./Tooltip";

export interface MoveTreePanelProps {
  tree: MoveTree;
  opening: OpeningInfo | null;
  onSelectNode: (id: string) => void;
  onStepStart: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onStepEnd: () => void;
  onPromoteVariation: (id: string) => void;
  onDeleteFromNode: (id: string) => void;
}

export function MoveTreePanel({
  tree,
  opening,
  onSelectNode,
  onStepStart,
  onStepBack,
  onStepForward,
  onStepEnd,
  onPromoteVariation,
  onDeleteFromNode,
}: MoveTreePanelProps) {
  const mainlineIds = getMainlineIds(tree).slice(1); // skip root
  const currentNode = tree.nodes[tree.currentId];
  const currentParent = currentNode?.parentId ? tree.nodes[currentNode.parentId] : null;
  const canPromote = Boolean(
    currentParent && currentParent.children.indexOf(tree.currentId) > 0
  );

  // Pair mainline moves into full-move rows using exact moveNumber and color
  const rows: Array<{ moveNum: number; white?: MoveNode; black?: MoveNode; variations: MoveNode[] }> = [];
  for (let i = 0; i < mainlineIds.length; i++) {
    const node = tree.nodes[mainlineIds[i]];
    if (!node) continue;
    const parent = node.parentId ? tree.nodes[node.parentId] : null;
    const siblings = parent ? parent.children.slice(1).map((id) => tree.nodes[id]).filter(Boolean) : [];
    const moveNum = node.moveNumber;
    if (node.color === "w") {
      rows.push({ moveNum, white: node, variations: siblings });
    } else {
      const last = rows[rows.length - 1];
      if (last && !last.black && last.moveNum === moveNum) {
        last.black = node;
        last.variations.push(...siblings);
      } else {
        rows.push({ moveNum, black: node, variations: siblings });
      }
    }
  }

  const renderMoveBtn = (node: MoveNode) => {
    const active = tree.currentId === node.id;
    const badge = node.classification ? CLASSIFICATION_META[node.classification] : null;
    return (
      <button
        key={node.id}
        type="button"
        onClick={() => onSelectNode(node.id)}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-sm font-mono font-bold transition ${
          active
            ? "bg-emerald-600 text-white font-extrabold"
            : "text-neutral-100 hover:bg-neutral-800"
        }`}
      >
        <span>{node.san}</span>
        {badge && (
          <span
            className="text-[10px] px-1 rounded font-extrabold text-white leading-tight"
            style={{ backgroundColor: badge.bg }}
          >
            {badge.symbol}
          </span>
        )}
      </button>
    );
  };

  const renderVariationLine = (startNode: MoveNode, depth = 0): React.ReactNode => {
    const items: React.ReactNode[] = [];
    let cur: MoveNode | undefined = startNode;
    let idx = 0;
    while (cur && idx < 400) {
      const node: MoveNode = cur;
      const showNum = node.color === "w" || idx === 0;
      const parent = node.parentId ? tree.nodes[node.parentId] : null;
      const subVars =
        idx > 0 && parent && parent.children[0] === node.id
          ? parent.children.slice(1).map((id) => tree.nodes[id]).filter(Boolean)
          : [];
      items.push(
        <React.Fragment key={node.id}>
          {showNum && (
            <span className="text-neutral-500 font-mono">
              {node.moveNumber}
              {node.color === "w" ? "." : "..."}
            </span>
          )}
          {renderMoveBtn(node)}
          {subVars.map((sv) => renderVariationLine(sv, depth + 1))}
        </React.Fragment>
      );
      cur = node.children[0] ? tree.nodes[node.children[0]] : undefined;
      idx++;
    }
    return (
      <div
        key={`var-${startNode.id}`}
        className={`col-span-3 py-0.5 text-[11px] text-neutral-400 flex flex-wrap items-center gap-1 border-l-2 border-neutral-700 ${
          depth === 0 ? "pl-3 ml-2" : "pl-2 ml-1 w-full"
        }`}
      >
        <span className="text-neutral-500">(</span>
        {items}
        <span className="text-neutral-500">)</span>
      </div>
    );
  };

  return (
    <div className="bg-neutral-900/95 border border-neutral-800 rounded-lg flex flex-col">
      {/* Opening Banner */}
      <div className="px-3 py-2 bg-neutral-950/60 border-b border-neutral-800 rounded-t-lg flex items-center justify-between gap-2 text-sm font-bold">
        <div className="flex items-center gap-1.5 min-w-0 text-neutral-100 truncate">
          <BookOpen className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="truncate">
            {opening ? `${opening.eco} · ${opening.name}` : "Starting Position"}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {canPromote && (
            <Tooltip
              title="Promote Variation"
              description="Make this sideline the main line of the game."
              align="right"
            >
              <button
                type="button"
                onClick={() => onPromoteVariation(tree.currentId)}
                aria-label="Promote variation to mainline"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-emerald-400"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          )}
          {tree.currentId !== tree.rootId && (
            <Tooltip
              title="Delete From Here"
              description="Remove this move and any following moves in this branch."
              align="right"
            >
              <button
                type="button"
                onClick={() => onDeleteFromNode(tree.currentId)}
                aria-label="Delete from this move"
                className="p-1 rounded hover:bg-neutral-800 text-neutral-400 hover:text-red-400"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Move List */}
      <div className="p-2 max-h-[200px] sm:max-h-[220px] overflow-y-auto overscroll-contain space-y-0.5">
        {rows.length === 0 ? (
          <div className="text-sm font-semibold text-neutral-400 text-center py-6">
            Play moves on the board or paste a PGN to analyze.
          </div>
        ) : (
          rows.map((row) => (
            <React.Fragment key={`row-${row.moveNum}-${row.white?.id ?? row.black?.id}`}>
              <div className="grid grid-cols-[40px_1fr_1fr] items-center gap-1 px-1 py-0.5 rounded hover:bg-neutral-800/30">
                <span className="text-xs font-mono font-bold text-neutral-400">{row.moveNum}.</span>
                <div>{row.white ? renderMoveBtn(row.white) : <span className="text-neutral-600 text-xs">...</span>}</div>
                <div>{row.black ? renderMoveBtn(row.black) : null}</div>
              </div>
              {row.variations.map((v) => renderVariationLine(v))}
            </React.Fragment>
          ))
        )}
      </div>

      {/* Navigation Footer */}
      <div className="grid grid-cols-4 border-t border-neutral-800 bg-neutral-950/60 rounded-b-lg">
        <Tooltip title="First Move (Home)" description="Jump back to the starting position." position="top" align="left" className="w-full">
          <button
            type="button"
            onClick={onStepStart}
            aria-label="First move"
            className="w-full py-2.5 sm:py-2 rounded-bl-lg flex justify-center hover:bg-neutral-800 active:bg-neutral-700 text-neutral-300"
          >
            <ChevronFirst className="w-4 h-4" />
          </button>
        </Tooltip>
        <Tooltip title="Previous Move (←)" description="Step backward one move." position="top" align="center" className="w-full">
          <button
            type="button"
            onClick={onStepBack}
            aria-label="Previous move"
            className="w-full py-2.5 sm:py-2 flex justify-center hover:bg-neutral-800 active:bg-neutral-700 text-neutral-300"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </Tooltip>
        <Tooltip title="Next Move (→)" description="Step forward one move." position="top" align="center" className="w-full">
          <button
            type="button"
            onClick={onStepForward}
            aria-label="Next move"
            className="w-full py-2.5 sm:py-2 flex justify-center hover:bg-neutral-800 active:bg-neutral-700 text-neutral-300"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </Tooltip>
        <Tooltip title="Last Move (End)" description="Jump to the end of the current line." position="top" align="right" className="w-full">
          <button
            type="button"
            onClick={onStepEnd}
            aria-label="Last move"
            className="w-full py-2.5 sm:py-2 rounded-br-lg flex justify-center hover:bg-neutral-800 active:bg-neutral-700 text-neutral-300"
          >
            <ChevronLast className="w-4 h-4" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
