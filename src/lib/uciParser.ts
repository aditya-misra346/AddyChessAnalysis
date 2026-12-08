import type { EvalScore } from "./wdl";

export interface ParsedInfo {
  depth: number;
  seldepth?: number;
  multipv: number;
  score?: EvalScore;
  wdl?: [number, number, number];
  nodes?: number;
  nps?: number;
  hashfull?: number;
  pv: string[];
}

export function parseUciInfoLine(line: string): ParsedInfo | null {
  if (!line.startsWith("info ") || line.startsWith("info string")) return null;
  const tokens = line.trim().split(/\s+/);
  let depth = -1;
  let seldepth: number | undefined;
  let multipv = 1;
  let score: EvalScore | undefined;
  let wdl: [number, number, number] | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let hashfull: number | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "depth" && i + 1 < tokens.length) {
      depth = Number.parseInt(tokens[++i], 10);
    } else if (tok === "seldepth" && i + 1 < tokens.length) {
      seldepth = Number.parseInt(tokens[++i], 10);
    } else if (tok === "multipv" && i + 1 < tokens.length) {
      multipv = Number.parseInt(tokens[++i], 10);
    } else if (tok === "score" && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const val = Number.parseInt(tokens[++i], 10);
      if ((kind === "cp" || kind === "mate") && Number.isFinite(val)) {
        score = { type: kind, value: val };
      }
    } else if (tok === "wdl" && i + 3 < tokens.length) {
      const w = Number.parseInt(tokens[++i], 10);
      const d = Number.parseInt(tokens[++i], 10);
      const l = Number.parseInt(tokens[++i], 10);
      if (Number.isFinite(w) && Number.isFinite(d) && Number.isFinite(l)) {
        wdl = [w, d, l];
      }
    } else if (tok === "nodes" && i + 1 < tokens.length) {
      nodes = Number.parseInt(tokens[++i], 10);
    } else if (tok === "nps" && i + 1 < tokens.length) {
      nps = Number.parseInt(tokens[++i], 10);
    } else if (tok === "hashfull" && i + 1 < tokens.length) {
      hashfull = Number.parseInt(tokens[++i], 10);
    } else if (tok === "pv") {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if (depth < 0) return null;
  const result: ParsedInfo = { depth, multipv, pv };
  if (seldepth !== undefined) result.seldepth = seldepth;
  if (score !== undefined) result.score = score;
  if (wdl !== undefined) result.wdl = wdl;
  if (nodes !== undefined) result.nodes = nodes;
  if (nps !== undefined) result.nps = nps;
  if (hashfull !== undefined) result.hashfull = hashfull;
  return result;
}

export function parseBestMoveLine(
  line: string
): { bestMove: string; ponder?: string } | null {
  if (!line.startsWith("bestmove ")) return null;
  const parts = line.trim().split(/\s+/);
  const bestMove = parts[1];
  if (!bestMove) return null;
  const ponderIdx = parts.indexOf("ponder");
  const ponder = ponderIdx !== -1 ? parts[ponderIdx + 1] : undefined;
  return ponder ? { bestMove, ponder } : { bestMove };
}
