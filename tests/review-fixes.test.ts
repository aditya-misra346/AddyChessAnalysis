import { describe, it, expect, vi } from "vitest";
import { detectBestWasmVariant, EngineClient, type WorkerLike } from "@/lib/engineClient";
import {
  createTree,
  addMove,
  exportPgn,
  importPgn,
  updateNodeAnnotation,
  getMainlineIds,
} from "@/lib/moveTree";
import { summarizeReview } from "@/lib/gameReview";
import nextConfig from "../next.config";

describe("Final Review Regression Tests (Critical & Important)", () => {
  it("#1: defers Threads/Hash setoption until bestmove and resets UCI_LimitStrength on cancel", async () => {
    const sent: string[] = [];
    const holder: { onmessage: ((ev: { data: unknown }) => void) | null } = { onmessage: null };
    const fakeWorker: WorkerLike = {
      postMessage: (msg: unknown) => {
        const m = msg as { type: string; cmd?: string };
        if (m.type === "init") {
          queueMicrotask(() => holder.onmessage?.({ data: { type: "ready" } }));
        } else if (m.type === "cmd" && m.cmd) {
          sent.push(m.cmd);
        }
      },
      terminate: vi.fn(),
      set onmessage(fn) {
        holder.onmessage = fn;
      },
      get onmessage() {
        return holder.onmessage;
      },
      onerror: null,
    };

    const client = new EngineClient({ workerFactory: () => fakeWorker });
    await client.initWithBuffer(new Uint8Array([1]), "simd");

    const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    client.analyzePosition(startFen, { depth: null, multiPV: 1 }, () => {});

    // Changing Threads/Hash while searching must NOT send setoption before stop + bestmove
    client.setOptions({ threads: 4, hashMb: 256 });
    const stopIdx = sent.indexOf("stop");
    const threadsBeforeBestmove = sent.findIndex((c) => c.includes("name Threads"));
    expect(stopIdx).toBeGreaterThan(-1);
    expect(threadsBeforeBestmove).toBe(-1);

    // Once bestmove arrives, deferred setoption commands execute cleanly
    holder.onmessage?.({ data: { type: "uci", line: "bestmove e2e4" } });
    expect(sent.some((c) => c === "setoption name Threads value 4")).toBe(true);
    expect(sent.some((c) => c === "setoption name Hash value 256")).toBe(true);

    // Cancelling a limited-strength Play search must reset UCI_LimitStrength back to false
    sent.length = 0;
    const playPromise = client.getBestMove(startFen, { movetimeMs: 500, elo: 1800 });
    client.stop();
    holder.onmessage?.({ data: { type: "uci", line: "bestmove d2d4" } });
    await expect(playPromise).rejects.toThrow(/cancel/i);
    expect(sent.some((c) => c === "setoption name UCI_LimitStrength value false")).toBe(true);
  });

  it("#2: detectBestWasmVariant returns 'relaxed' on modern V8 supporting Relaxed SIMD", () => {
    expect(detectBestWasmVariant()).toBe("relaxed");
  });

  it("#3: superseded initWithBuffer cancels cleanly without firing timeout error", async () => {
    vi.useFakeTimers();
    try {
      const workers: Array<{ onmessage: ((ev: { data: unknown }) => void) | null; terminated: boolean }> = [];
      const client = new EngineClient({
        workerFactory: () => {
          const w = {
            onmessage: null as ((ev: { data: unknown }) => void) | null,
            onerror: null,
            terminated: false,
            postMessage: (msg: unknown) => {
              const m = msg as { type: string };
              // Only the second worker replies ready (simulates StrictMode double mount)
              if (m.type === "init" && workers.length === 2) {
                queueMicrotask(() => w.onmessage?.({ data: { type: "ready" } }));
              }
            },
            terminate: () => {
              w.terminated = true;
            },
          };
          workers.push(w);
          return w;
        },
      });

      const p1 = client.initWithBuffer(new Uint8Array([1]), "simd");
      const p2 = client.initWithBuffer(new Uint8Array([1]), "simd");

      await expect(p1).rejects.toThrow(/superseded|cancelled/i);
      await expect(p2).resolves.toBeUndefined();
      // Advancing past 45s must not throw or crash
      vi.advanceTimersByTime(50000);
      expect(client.isReady()).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("#4: preserves Black-to-move color and fullmove number in MoveTree, PGN export, and Review", () => {
    const blackToMoveFen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 5";
    let tree = createTree(blackToMoveFen);
    tree = addMove(tree, "c5");
    const blackNode = tree.nodes[tree.currentId];
    expect(blackNode.color).toBe("b");
    expect(blackNode.moveNumber).toBe(5);

    tree = addMove(tree, "Nf3");
    const whiteNode = tree.nodes[tree.currentId];
    expect(whiteNode.color).toBe("w");
    expect(whiteNode.moveNumber).toBe(6);

    const pgn = exportPgn(tree);
    expect(pgn).toContain("5... c5 6. Nf3");

    tree = updateNodeAnnotation(tree, blackNode.id, { classification: "blunder", epLoss: 0.4 });
    tree = updateNodeAnnotation(tree, whiteNode.id, { classification: "best", epLoss: 0 });
    const summary = summarizeReview(getMainlineIds(tree).map((id) => tree.nodes[id]));
    expect(summary.blackCounts.blunder).toBe(1);
    expect(summary.whiteCounts.blunder).toBe(0);
    expect(summary.whiteCounts.best).toBe(1);
    expect(summary.whiteAccuracy).toBeGreaterThan(summary.blackAccuracy);
  });

  it("#8: scopes immutable cache header to hashed NNUE chunks only (not worker.js or manifest)", async () => {
    const rules = await nextConfig.headers!();
    const immutableRules = rules.filter((r) =>
      r.headers.some((h) => h.key === "Cache-Control" && h.value.includes("immutable"))
    );
    expect(immutableRules.length).toBeGreaterThan(0);
    expect(immutableRules.every((r) => r.source.includes("nnue"))).toBe(true);
  });

  it("#10: multi-game PGN imports only the first game without merging headers", () => {
    const multiPgn = `[Event "Game 1"]\n[White "Alice"]\n\n1. e4 e5 1-0\n\n[Event "Game 2"]\n[White "Bob"]\n[FEN "4k3/8/8/8/8/8/8/4K3 w - - 0 1"]\n\n1. Kd2 Kd7 *`;
    const tree = importPgn(multiPgn);
    expect(tree.headers.White).toBe("Alice");
    const mainline = getMainlineIds(tree).slice(1).map((id) => tree.nodes[id].san);
    expect(mainline).toEqual(["e4", "e5"]);
  });
});
