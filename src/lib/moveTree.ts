/**
 * Immutable branching variation move tree backed by chess.js.
 * Supports mainline + nested sidelines, UCI<->SAN conversion, and PGN import/export.
 */
import { Chess } from "chess.js";
import type { EvalScore } from "./wdl";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export type Classification =
  | "book"
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "miss"
  | "blunder";

export interface MoveNode {
  id: string;
  parentId: string | null;
  children: string[];
  fen: string;
  san: string;
  uci: string;
  from: string;
  to: string;
  ply: number;
  color: "w" | "b";
  moveNumber: number;
  comment?: string;
  evalScore?: EvalScore;
  wdl?: [number, number, number];
  bestMoveUci?: string;
  classification?: Classification;
  epLoss?: number;
}

export interface MoveTree {
  rootId: string;
  currentId: string;
  nodes: Record<string, MoveNode>;
  headers: Record<string, string>;
  nextId: number;
}

export function createTree(
  initialFen = START_FEN,
  headers: Record<string, string> = {}
): MoveTree {
  const chess = new Chess(initialFen);
  const fen = chess.fen();
  const fullmove = Number.parseInt(fen.split(" ")[5] ?? "1", 10) || 1;
  const sideToMove: "w" | "b" = fen.split(" ")[1] === "b" ? "b" : "w";
  const root: MoveNode = {
    id: "n0",
    parentId: null,
    children: [],
    fen,
    san: "",
    uci: "",
    from: "",
    to: "",
    ply: 0,
    color: sideToMove === "w" ? "b" : "w",
    moveNumber: fullmove,
  };
  return {
    rootId: "n0",
    currentId: "n0",
    nodes: { n0: root },
    headers: { ...headers },
    nextId: 1,
  };
}

export function parseUciMove(uci: string): { from: string; to: string; promotion?: string } | null {
  const clean = uci.trim().toLowerCase();
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(clean)) return null;
  return {
    from: clean.slice(0, 2),
    to: clean.slice(2, 4),
    promotion: clean.length === 5 ? clean[4] : undefined,
  };
}

export function addMove(tree: MoveTree, moveInput: string): MoveTree {
  const parent = tree.nodes[tree.currentId];
  if (!parent) return tree;

  const chess = new Chess(parent.fen);
  const moverColor: "w" | "b" = chess.turn();
  const moveNumber = Number.parseInt(parent.fen.split(" ")[5] ?? "1", 10) || 1;
  const uciParsed = parseUciMove(moveInput);
  let played;
  try {
    played = uciParsed ? chess.move(uciParsed) : chess.move(moveInput);
  } catch {
    return tree;
  }
  if (!played) return tree;

  const uci = `${played.from}${played.to}${played.promotion ?? ""}`;
  // Reuse existing child if move already exists at this node
  for (const childId of parent.children) {
    if (tree.nodes[childId]?.uci === uci) {
      return { ...tree, currentId: childId };
    }
  }

  const id = `n${tree.nextId}`;
  const child: MoveNode = {
    id,
    parentId: parent.id,
    children: [],
    fen: chess.fen(),
    san: played.san,
    uci,
    from: played.from,
    to: played.to,
    ply: parent.ply + 1,
    color: moverColor,
    moveNumber,
  };

  return {
    ...tree,
    currentId: id,
    nextId: tree.nextId + 1,
    nodes: {
      ...tree.nodes,
      [parent.id]: {
        ...parent,
        children: [...parent.children, id],
      },
      [id]: child,
    },
  };
}

export function goToNode(tree: MoveTree, id: string): MoveTree {
  if (!tree.nodes[id]) return tree;
  return { ...tree, currentId: id };
}

export function stepBack(tree: MoveTree): MoveTree {
  const cur = tree.nodes[tree.currentId];
  if (!cur?.parentId) return tree;
  return { ...tree, currentId: cur.parentId };
}

export function stepForward(tree: MoveTree): MoveTree {
  const cur = tree.nodes[tree.currentId];
  if (!cur || cur.children.length === 0) return tree;
  return { ...tree, currentId: cur.children[0] };
}

export function goToStart(tree: MoveTree): MoveTree {
  return { ...tree, currentId: tree.rootId };
}

export function goToEnd(tree: MoveTree): MoveTree {
  let id = tree.currentId;
  while (tree.nodes[id]?.children.length) {
    id = tree.nodes[id].children[0];
  }
  return { ...tree, currentId: id };
}

export function promoteVariation(tree: MoveTree, nodeId: string): MoveTree {
  const node = tree.nodes[nodeId];
  if (!node?.parentId) return tree;
  const parent = tree.nodes[node.parentId];
  const idx = parent.children.indexOf(nodeId);
  if (idx <= 0) return tree;
  const newChildren = [nodeId, ...parent.children.filter((c) => c !== nodeId)];
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [parent.id]: { ...parent, children: newChildren },
    },
  };
}

export function deleteFromNode(tree: MoveTree, nodeId: string): MoveTree {
  if (nodeId === tree.rootId || !tree.nodes[nodeId]) return tree;
  const target = tree.nodes[nodeId];
  const parentId = target.parentId!;
  const toDelete = new Set<string>();
  const stack = [nodeId];
  while (stack.length > 0) {
    const id = stack.pop()!;
    toDelete.add(id);
    for (const c of tree.nodes[id]?.children ?? []) {
      stack.push(c);
    }
  }
  const newNodes: Record<string, MoveNode> = {};
  for (const [k, v] of Object.entries(tree.nodes)) {
    if (!toDelete.has(k)) newNodes[k] = v;
  }
  const parent = newNodes[parentId];
  newNodes[parentId] = {
    ...parent,
    children: parent.children.filter((c) => c !== nodeId),
  };
  const nextCurrent = toDelete.has(tree.currentId) ? parentId : tree.currentId;
  return {
    ...tree,
    currentId: nextCurrent,
    nodes: newNodes,
  };
}

export function updateNodeAnnotation(
  tree: MoveTree,
  nodeId: string,
  patch: Partial<
    Pick<MoveNode, "comment" | "evalScore" | "wdl" | "bestMoveUci" | "classification" | "epLoss">
  >
): MoveTree {
  const existing = tree.nodes[nodeId];
  if (!existing) return tree;
  return {
    ...tree,
    nodes: {
      ...tree.nodes,
      [nodeId]: { ...existing, ...patch },
    },
  };
}

export function getMainlineIds(tree: MoveTree): string[] {
  const ids: string[] = [tree.rootId];
  let cur = tree.nodes[tree.rootId];
  while (cur && cur.children.length > 0) {
    const nextId = cur.children[0];
    ids.push(nextId);
    cur = tree.nodes[nextId];
  }
  return ids;
}

export function getPathToNode(tree: MoveTree, nodeId: string): MoveNode[] {
  const path: MoveNode[] = [];
  let cur: MoveNode | undefined = tree.nodes[nodeId];
  while (cur) {
    path.push(cur);
    cur = cur.parentId ? tree.nodes[cur.parentId] : undefined;
  }
  return path.reverse();
}

/**
 * Converts a sequence of UCI moves starting from `fen` into SAN strings.
 * Stops cleanly if an illegal or truncated move is encountered.
 */
export function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  let chess: Chess;
  try {
    chess = new Chess(fen);
  } catch {
    return [];
  }
  const out: string[] = [];
  for (const uci of uciMoves) {
    const parsed = parseUciMove(uci);
    if (!parsed) break;
    try {
      const m = chess.move(parsed);
      if (!m) break;
      out.push(m.san);
    } catch {
      break;
    }
  }
  return out;
}

// ---------- PGN Import / Export with Variations & Comments ----------

const NAG_MAP: Partial<Record<Classification, string>> = {
  brilliant: "$3",
  great: "$1",
  inaccuracy: "$6",
  mistake: "$2",
  blunder: "$4",
};

function formatMoveNumber(node: MoveNode, forceBlackDots: boolean): string {
  if (node.color === "w") return `${node.moveNumber}. `;
  return forceBlackDots ? `${node.moveNumber}... ` : "";
}

function serializeBranch(tree: MoveTree, startId: string, forceNumber: boolean): string {
  const tokens: string[] = [];
  let curId: string | undefined = startId;
  let needNum = forceNumber;

  while (curId) {
    const node: MoveNode | undefined = tree.nodes[curId];
    if (!node) break;
    const prefix = formatMoveNumber(node, needNum);
    let tok = `${prefix}${node.san}`;
    const nag = node.classification ? NAG_MAP[node.classification] : undefined;
    if (nag) tok += ` ${nag}`;
    if (node.comment) tok += ` {${node.comment.replace(/[{}]/g, "")}}`;
    tokens.push(tok);

    // Emit sibling variations attached to node's parent right after the mainline move
    const parent = node.parentId ? tree.nodes[node.parentId] : undefined;
    if (parent && parent.children[0] === node.id && parent.children.length > 1) {
      for (let i = 1; i < parent.children.length; i++) {
        tokens.push(`(${serializeBranch(tree, parent.children[i], true)})`);
      }
      needNum = true;
    } else {
      needNum = node.color === "b";
    }

    curId = node.children[0];
  }

  return tokens.join(" ");
}

export function exportPgn(tree: MoveTree): string {
  const headerLines: string[] = [];
  const rootFen = tree.nodes[tree.rootId].fen;
  const headers = { ...tree.headers };
  if (rootFen !== START_FEN) {
    headers.SetUp = "1";
    headers.FEN = rootFen;
  }
  for (const [k, v] of Object.entries(headers)) {
    headerLines.push(`[${k} "${v}"]`);
  }

  const root = tree.nodes[tree.rootId];
  const body = root.children.length > 0 ? serializeBranch(tree, root.children[0], true) : "";
  const result = headers.Result || "*";
  const movetext = body ? `${body} ${result}` : result;
  return headerLines.length > 0 ? `${headerLines.join("\n")}\n\n${movetext}` : movetext;
}

type PgnToken =
  | { type: "lparen" }
  | { type: "rparen" }
  | { type: "comment"; text: string }
  | { type: "word"; text: string };

function tokenizePgnBody(body: string): PgnToken[] {
  const tokens: PgnToken[] = [];
  let i = 0;
  while (i < body.length) {
    const ch = body[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "(") {
      tokens.push({ type: "lparen" });
      i++;
      continue;
    }
    if (ch === ")") {
      tokens.push({ type: "rparen" });
      i++;
      continue;
    }
    if (ch === "{") {
      const end = body.indexOf("}", i + 1);
      const text = end === -1 ? body.slice(i + 1) : body.slice(i + 1, end);
      tokens.push({ type: "comment", text: text.trim() });
      i = end === -1 ? body.length : end + 1;
      continue;
    }
    if (ch === ";") {
      const end = body.indexOf("\n", i + 1);
      i = end === -1 ? body.length : end + 1;
      continue;
    }
    let j = i;
    while (j < body.length && !/[\s(){};]/.test(body[j])) j++;
    tokens.push({ type: "word", text: body.slice(i, j) });
    i = j;
  }
  return tokens;
}

export function importPgn(rawPgn: string): MoveTree {
  const headers: Record<string, string> = {};
  const lines = rawPgn.replace(/\r\n/g, "\n").split("\n");
  const bodyLines: string[] = [];
  let seenBody = false;

  for (const line of lines) {
    const trimmed = line.trim();
    const m = trimmed.match(/^\[([A-Za-z0-9_]+)\s+"(.*)"\]$/);
    if (m) {
      // Stop at the start of a second game in multi-game PGNs
      if (seenBody) break;
      headers[m[1]] = m[2];
    } else {
      if (trimmed.length > 0) seenBody = true;
      bodyLines.push(line);
    }
  }

  let initialFen = START_FEN;
  if (headers.FEN) {
    try {
      new Chess(headers.FEN);
      initialFen = headers.FEN;
    } catch {
      initialFen = START_FEN;
    }
  }

  let tree = createTree(initialFen, headers);
  const tokens = tokenizePgnBody(bodyLines.join(" "));
  const branchStack: string[] = [];

  for (const tok of tokens) {
    if (tok.type === "lparen") {
      // A variation branches from the parent of the current move
      const cur = tree.nodes[tree.currentId];
      branchStack.push(tree.currentId);
      if (cur?.parentId) {
        tree = goToNode(tree, cur.parentId);
      }
      continue;
    }
    if (tok.type === "rparen") {
      const prev = branchStack.pop();
      if (prev) tree = goToNode(tree, prev);
      continue;
    }
    if (tok.type === "comment") {
      if (tree.currentId !== tree.rootId && !tok.text.startsWith("[%")) {
        tree = updateNodeAnnotation(tree, tree.currentId, { comment: tok.text });
      }
      continue;
    }
    const w = tok.text;
    // Skip move numbers, results, and NAGs
    if (
      /^\d+\.+$/.test(w) ||
      /^\$\d+$/.test(w) ||
      w === "1-0" ||
      w === "0-1" ||
      w === "1/2-1/2" ||
      w === "*"
    ) {
      continue;
    }
    const stripped = w.replace(/^\d+\.+/, "").replace(/[!?]+$/, "");
    if (!stripped) continue;
    tree = addMove(tree, stripped);
  }

  return goToStart(tree);
}
