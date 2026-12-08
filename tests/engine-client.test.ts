import { describe, it, expect, vi } from "vitest";
import { parseUciInfoLine, parseBestMoveLine } from "@/lib/uciParser";
import { loadNnueWeights } from "@/lib/nnueCache";
import { EngineClient, getHardwarePreset, type WorkerLike } from "@/lib/engineClient";

describe("UCI Parser", () => {
  it("parses MultiPV info lines with cp, mate, WDL, nodes, nps, hashfull, and pv", () => {
    const line =
      "info depth 22 seldepth 31 multipv 2 score cp 48 wdl 210 680 110 nodes 1234567 nps 2450000 hashfull 120 tbhits 0 time 503 pv e2e4 c7c5 g1f3";
    const parsed = parseUciInfoLine(line);
    expect(parsed).toEqual({
      depth: 22,
      seldepth: 31,
      multipv: 2,
      score: { type: "cp", value: 48 },
      wdl: [210, 680, 110],
      nodes: 1234567,
      nps: 2450000,
      hashfull: 120,
      pv: ["e2e4", "c7c5", "g1f3"],
    });

    const mateLine = "info depth 14 seldepth 18 multipv 1 score mate -3 pv d8h4";
    expect(parseUciInfoLine(mateLine)?.score).toEqual({ type: "mate", value: -3 });

    expect(parseBestMoveLine("bestmove e2e4 ponder e7e5")).toEqual({
      bestMove: "e2e4",
      ponder: "e7e5",
    });
  });
});

describe("NNUE Cache & Integrity (Review Focus #4)", () => {
  it("rejects corrupted/truncated chunks on SHA-256 mismatch without caching", async () => {
    const manifest = {
      fileName: "nn-1a298aa575a0.nnue",
      sha256: "1a298aa575a00000000000000000000000000000000000000000000000000000",
      totalBytes: 8,
      chunkCount: 2,
      chunks: [
        { name: "p0", bytes: 4, sha256: "aaa" },
        { name: "p1", bytes: 4, sha256: "bbb" },
      ],
    };

    const mockFetch = vi.fn(async (url: string) => {
      if (url.endsWith("manifest.json")) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      // Return wrong bytes (mismatching manifest.sha256)
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 });
    });

    await expect(
      loadNnueWeights({
        baseUrl: "/engine/nnue",
        fetchImpl: mockFetch as unknown as typeof fetch,
        skipIndexedDb: true,
      })
    ).rejects.toThrow(/SHA-256|corrupt|mismatch/i);
  });
});

describe("EngineClient Search-ID Fencing & Presets (Review Focus #1)", () => {
  it("computes sensible hardware presets", () => {
    expect(getHardwarePreset("balanced", 10)).toEqual({
      threads: 8,
      hashMb: 128,
      depthCap: 24,
    });
    expect(getHardwarePreset("battery", 10)).toEqual({
      threads: 2,
      hashMb: 64,
      depthCap: 18,
    });
    expect(getHardwarePreset("max", 10)).toEqual({
      threads: 10,
      hashMb: 512,
      depthCap: null,
    });
  });

  it("drops stale UCI info lines from superseded searchId when scrubbing moves rapidly", async () => {
    const sent: Array<{ type: string; cmd?: string }> = [];
    const holder: { onmessage: ((ev: { data: unknown }) => void) | null } = { onmessage: null };

    const fakeWorker: WorkerLike = {
      postMessage: (msg: unknown) => {
        const m = msg as { type: string; cmd?: string };
        sent.push(m);
        if (m.type === "init") {
          queueMicrotask(() => holder.onmessage?.({ data: { type: "ready" } }));
        }
      },
      terminate: vi.fn(),
      set onmessage(fn: ((ev: { data: unknown }) => void) | null) {
        holder.onmessage = fn;
      },
      get onmessage() {
        return holder.onmessage;
      },
      onerror: null,
    };

    const client = new EngineClient({ workerFactory: () => fakeWorker });
    await client.initWithBuffer(new Uint8Array([1, 2, 3]), "simd");

    const receivedFens: string[] = [];
    const fen1 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    const fen2 = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";

    client.analyzePosition(fen1, { depth: 20, multiPV: 1 }, (snap) => {
      receivedFens.push(`fen1:${snap.depth}`);
    });
    // Rapidly scrub to fen2 before fen1 finishes
    client.analyzePosition(fen2, { depth: 20, multiPV: 1 }, (snap) => {
      receivedFens.push(`fen2:${snap.depth}`);
    });

    // Late info line from fen1 arrives BEFORE bestmove of fen1 -> must be dropped!
    holder.onmessage?.({
      data: {
        type: "uci",
        line: "info depth 12 seldepth 16 multipv 1 score cp 35 wdl 180 700 120 nodes 5000 nps 100000 pv c7c5",
      },
    });
    // Fen1 finishes with bestmove -> triggers fen2 go command
    holder.onmessage?.({ data: { type: "uci", line: "bestmove c7c5" } });
    // Now info line from fen2 arrives -> must be delivered!
    holder.onmessage?.({
      data: {
        type: "uci",
        line: "info depth 14 seldepth 18 multipv 1 score cp 22 wdl 150 720 130 nodes 8000 nps 120000 pv g1f3",
      },
    });

    // Flush throttle timer
    await new Promise((r) => setTimeout(r, 60));

    expect(receivedFens.some((x) => x.startsWith("fen1:"))).toBe(false);
    expect(receivedFens).toContain("fen2:14");
    expect(sent.some((m) => m.cmd === "stop")).toBe(true);
  });

  it("marks intermediate info snapshots isFinal=false and bestmove snapshot isFinal=true", async () => {
    const holder: { onmessage: ((ev: { data: unknown }) => void) | null } = { onmessage: null };
    const fakeWorker: WorkerLike = {
      postMessage: (msg: unknown) => {
        const m = msg as { type: string };
        if (m.type === "init") {
          queueMicrotask(() => holder.onmessage?.({ data: { type: "ready" } }));
        }
      },
      terminate: vi.fn(),
      set onmessage(fn: ((ev: { data: unknown }) => void) | null) {
        holder.onmessage = fn;
      },
      get onmessage() {
        return holder.onmessage;
      },
      onerror: null,
    };

    const client = new EngineClient({ workerFactory: () => fakeWorker });
    await client.initWithBuffer(new Uint8Array([1, 2, 3]), "simd");

    const fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    const updates: Array<{ depth: number; isFinal: boolean }> = [];
    client.analyzePosition(fen, { depth: 24, multiPV: 3 }, (snap) => {
      updates.push({ depth: snap.depth, isFinal: snap.isFinal });
    });

    holder.onmessage?.({
      data: {
        type: "uci",
        line: "info depth 15 seldepth 20 multipv 1 score cp 28 nodes 50000 nps 1000000 pv e2e4",
      },
    });
    await new Promise((r) => setTimeout(r, 60));

    holder.onmessage?.({
      data: {
        type: "uci",
        line: "info depth 24 seldepth 32 multipv 1 score cp 32 nodes 500000 nps 1000000 pv e2e4",
      },
    });
    holder.onmessage?.({
      data: { type: "uci", line: "bestmove e2e4 ponder e7e5" },
    });

    expect(updates[0]).toEqual({ depth: 15, isFinal: false });
    expect(updates[updates.length - 1]).toEqual({ depth: 24, isFinal: true });
  });
});
