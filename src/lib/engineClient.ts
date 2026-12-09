/**
 * Main-thread async Stockfish 19 WASM UCI client with:
 * - Runtime WebAssembly Relaxed-SIMD detection
 * - Search-ID fencing (drops stale UCI info lines on rapid move scrubbing)
 * - 25 Hz throttled UI snapshots
 * - Laptop-friendly hardware presets & visibility auto-pause
 */
import { loadNnueWeights } from "./nnueCache";
import { parseBestMoveLine, parseUciInfoLine, type ParsedInfo } from "./uciParser";
import { toWhitePerspective, type EvalScore } from "./wdl";
import { uciLineToSan } from "./moveTree";

export type EngineVariant = "relaxed" | "simd";
export type HardwarePresetName = "balanced" | "max" | "battery";

export interface HardwarePreset {
  threads: number;
  hashMb: number;
  depthCap: number | null;
  maxTimeMs: number | null;
}

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth: number;
  score: EvalScore; // White perspective
  wdl?: [number, number, number]; // side-to-move permille
  pvUci: string[];
  pvSan: string[];
}

export interface EngineSnapshot {
  fen: string;
  depth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  hashfull: number;
  lines: EngineLine[];
  bestMove?: string;
  isFinal: boolean;
}

export interface EngineOptions {
  threads?: number;
  hashMb?: number;
  multiPV?: number;
  limitStrength?: boolean;
  elo?: number;
}

export interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}

export function getHardwarePreset(
  preset: HardwarePresetName,
  cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4
): HardwarePreset {
  const safeCores = Math.max(1, Math.min(16, Math.floor(cores)));
  if (preset === "battery") {
    return { threads: Math.min(2, safeCores), hashMb: 64, depthCap: 16, maxTimeMs: 900 };
  }
  if (preset === "max") {
    return { threads: safeCores, hashMb: 512, depthCap: null, maxTimeMs: null };
  }
  // Balanced preset: leave 1 core free for responsive UI, cap at depth 19 or 1.2s max per position
  const balancedThreads = Math.max(1, Math.min(8, safeCores > 2 ? safeCores - 1 : safeCores));
  return { threads: balancedThreads, hashMb: 128, depthCap: 19, maxTimeMs: 1200 };
}

/**
 * Detects WebAssembly Relaxed SIMD support using a minimal valid wasm module
 * containing `i32x4.relaxed_dot_i8x16_i7x16_add_s` (opcode 0xfd 0x113).
 */
export function detectBestWasmVariant(): EngineVariant {
  if (typeof WebAssembly === "undefined" || typeof WebAssembly.validate !== "function") {
    return "simd";
  }
  // Minimal valid module testing v128 + i32x4.relaxed_dot_i8x16_i7x16_add_s
  const relaxedDotTest = new Uint8Array([
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    0x01, 0x08, 0x01, 0x60, 0x03, 0x7b, 0x7b, 0x7b, 0x01, 0x7b,
    0x03, 0x02, 0x01, 0x00,
    0x0a, 0x0d, 0x01, 0x0b, 0x00,
    0x20, 0x00, 0x20, 0x01, 0x20, 0x02,
    0xfd, 0x93, 0x02,
    0x0b,
  ]);
  try {
    return WebAssembly.validate(relaxedDotTest) ? "relaxed" : "simd";
  } catch {
    return "simd";
  }
}

interface RawEngineLine {
  multipv: number;
  depth: number;
  seldepth: number;
  score: EvalScore;
  wdl?: [number, number, number];
  pvUci: string[];
}

interface ActiveSearch {
  id: number;
  fen: string;
  turn: "w" | "b";
  depth: number | null;
  movetimeMs?: number | null;
  multiPV: number;
  superseded: boolean;
  stopSent: boolean;
  linesByPv: Map<number, RawEngineLine>;
  lastCompletedLines: RawEngineLine[];
  sanCache: Map<string, string[]>;
  maxDepth: number;
  seldepth: number;
  nodes: number;
  nps: number;
  hashfull: number;
  onUpdate?: (snap: EngineSnapshot) => void;
  onComplete?: (snap: EngineSnapshot) => void;
  onCancel?: () => void;
}

export class EngineClient {
  private worker: WorkerLike | null = null;
  private workerFactory: () => WorkerLike;
  private ready = false;
  private variant: EngineVariant = "simd";
  private searchSeq = 0;
  private active: ActiveSearch | null = null;
  private pending: ActiveSearch | null = null;
  private pendingOptions: EngineOptions | null = null;
  private activeInitCancel: (() => void) | null = null;
  private initSeq = 0;
  private throttleTimer: ReturnType<typeof setTimeout> | null = null;
  private currentMultiPV = 3;
  private currentLimitStrength = false;
  private currentElo = 2000;
  private pausedByVisibility = false;
  private lastContinuousRequest: {
    fen: string;
    opts: { depth: number | null; movetimeMs?: number | null; multiPV: number };
    onUpdate: (snap: EngineSnapshot) => void;
  } | null = null;
  private onVisibilityChangeBound: (() => void) | null = null;
  private onErrorCb?: (err: string) => void;

  constructor(config: { workerFactory?: () => WorkerLike; onError?: (err: string) => void } = {}) {
    this.workerFactory =
      config.workerFactory ??
      (() => new Worker("/engine/worker.js", { type: "module" }) as unknown as WorkerLike);
    this.onErrorCb = config.onError;
  }

  getVariant(): EngineVariant {
    return this.variant;
  }

  isReady(): boolean {
    return this.ready;
  }

  async init(opts: {
    preset?: HardwarePreset;
    multiPV?: number;
    customNnueFile?: File;
    onProgress?: (pct: number, stage: string) => void;
  } = {}): Promise<EngineVariant> {
    if (typeof window !== "undefined" && !window.crossOriginIsolated) {
      throw new Error(
        "Cross-Origin Isolation (COOP/COEP) is required for AddyIntelligence. Open this app directly in Chrome, Edge, Brave, Firefox, or Safari."
      );
    }

    const myInitSeq = ++this.initSeq;
    const variant = detectBestWasmVariant();
    const nnueBytes = await loadNnueWeights({
      customFile: opts.customNnueFile,
      onProgress: opts.onProgress,
    });
    if (myInitSeq !== this.initSeq) {
      throw new Error("Engine initialization superseded");
    }

    opts.onProgress?.(99, "Starting AddyIntelligence...");
    await this.initWithBuffer(nnueBytes, variant, opts.preset, opts.multiPV ?? 3);
    if (myInitSeq !== this.initSeq) {
      throw new Error("Engine initialization superseded");
    }
    this.attachVisibilityListener();
    opts.onProgress?.(100, "AddyIntelligence ready");
    return variant;
  }

  async initWithBuffer(
    nnueBytes: Uint8Array,
    variant: EngineVariant,
    preset?: HardwarePreset,
    multiPV = 3
  ): Promise<void> {
    this.dispose();
    this.variant = variant;
    this.currentMultiPV = multiPV;
    const hw = preset ?? getHardwarePreset("balanced");
    const worker = this.workerFactory();
    this.worker = worker;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const finish = (fn: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        if (this.activeInitCancel === cancelInit) {
          this.activeInitCancel = null;
        }
        fn();
      };

      const cancelInit = () => {
        finish(() => reject(new Error("Engine initialization superseded")));
      };
      this.activeInitCancel = cancelInit;

      const timeout = setTimeout(
        () => finish(() => reject(new Error("AddyIntelligence worker init timed out"))),
        45000
      );

      worker.onmessage = (ev) => {
        const msg = ev.data as { type?: string; line?: string; message?: string };
        if (!msg) return;
        if (msg.type === "ready") {
          finish(() => {
            this.ready = true;
            resolve();
          });
        } else if (msg.type === "error") {
          const errText = msg.message || "Engine worker error";
          this.onErrorCb?.(errText);
          if (!this.ready) finish(() => reject(new Error(errText)));
        } else if (msg.type === "uci" && msg.line) {
          this.handleUciLine(msg.line);
        }
      };

      worker.onerror = (err) => {
        const errText = err instanceof Error ? err.message : "Worker crashed";
        this.onErrorCb?.(errText);
        if (!this.ready) finish(() => reject(new Error(errText)));
      };

      // Copy into transferable buffer so caller's buffer isn't detached unexpectedly
      const copy = new Uint8Array(nnueBytes.byteLength);
      copy.set(nnueBytes);
      worker.postMessage(
        {
          type: "init",
          variant,
          nnueBuffer: copy.buffer,
          threads: hw.threads,
          hashMb: hw.hashMb,
          multiPV,
        },
        [copy.buffer]
      );
    });
  }

  private send(cmd: string): void {
    if (!this.worker || !this.ready) return;
    this.worker.postMessage({ type: "cmd", cmd });
  }

  private applyOptionsNow(opts: EngineOptions): void {
    if (!this.ready) return;
    if (opts.threads !== undefined) {
      this.send(`setoption name Threads value ${Math.max(1, Math.min(16, opts.threads))}`);
    }
    if (opts.hashMb !== undefined) {
      this.send(`setoption name Hash value ${Math.max(16, Math.min(1024, opts.hashMb))}`);
    }
    if (opts.multiPV !== undefined) {
      this.currentMultiPV = Math.max(1, Math.min(5, opts.multiPV));
      this.send(`setoption name MultiPV value ${this.currentMultiPV}`);
    }
    if (opts.limitStrength !== undefined) {
      this.currentLimitStrength = opts.limitStrength;
      this.send(`setoption name UCI_LimitStrength value ${opts.limitStrength ? "true" : "false"}`);
    }
    if (opts.elo !== undefined) {
      this.currentElo = Math.max(2000, Math.min(3190, opts.elo));
      this.send(`setoption name UCI_Elo value ${this.currentElo}`);
    }
  }

  private flushPendingOptions(): void {
    if (!this.pendingOptions) return;
    const opts = this.pendingOptions;
    this.pendingOptions = null;
    this.applyOptionsNow(opts);
  }

  setOptions(opts: EngineOptions): void {
    if (!this.ready) return;
    // Never send blocking setoption (Threads/Hash/UCI_LimitStrength) while a search is running
    // because Stockfish's resize_threads/set_tt_size blocks on wait_for_search_finished().
    if (this.active) {
      this.pendingOptions = { ...(this.pendingOptions ?? {}), ...opts };
      this.active.superseded = true;
      if (!this.active.stopSent) {
        this.active.stopSent = true;
        this.send("stop");
      }
      if (!this.pending && this.lastContinuousRequest) {
        const { fen, opts: searchOpts, onUpdate } = this.lastContinuousRequest;
        const nextMultiPV = opts.multiPV ?? searchOpts.multiPV;
        this.lastContinuousRequest = {
          fen,
          opts: { ...searchOpts, multiPV: nextMultiPV },
          onUpdate,
        };
        this.pending = {
          id: ++this.searchSeq,
          fen,
          turn: fen.split(" ")[1] === "b" ? "b" : "w",
          depth: searchOpts.depth,
          movetimeMs: searchOpts.movetimeMs,
          multiPV: nextMultiPV,
          superseded: false,
          stopSent: false,
          linesByPv: new Map(),
          lastCompletedLines: [],
          sanCache: new Map(),
          maxDepth: 0,
          seldepth: 0,
          nodes: 0,
          nps: 0,
          hashfull: 0,
          onUpdate,
        };
      }
      return;
    }
    this.applyOptionsNow(opts);
  }

  analyzePosition(
    fen: string,
    opts: { depth: number | null; movetimeMs?: number | null; multiPV: number },
    onUpdate: (snap: EngineSnapshot) => void
  ): number {
    this.lastContinuousRequest = { fen, opts, onUpdate };
    this.pausedByVisibility = false;
    return this.enqueueSearch({
      fen,
      depth: opts.depth,
      movetimeMs: opts.movetimeMs,
      multiPV: opts.multiPV,
      onUpdate,
    });
  }

  evaluateOnce(fen: string, depth: number, multiPV = 2): Promise<EngineSnapshot> {
    this.lastContinuousRequest = null;
    return new Promise((resolve, reject) => {
      this.enqueueSearch({
        fen,
        depth,
        multiPV,
        onComplete: resolve,
        onCancel: () => reject(new Error("Search cancelled")),
      });
    });
  }

  getBestMove(
    fen: string,
    opts: { movetimeMs?: number; depth?: number; elo?: number | null } = {}
  ): Promise<string> {
    this.lastContinuousRequest = null;
    const useLimit = opts.elo != null;
    if (useLimit) {
      this.pendingOptions = {
        ...(this.pendingOptions ?? {}),
        limitStrength: true,
        elo: opts.elo!,
      };
    } else if (this.currentLimitStrength) {
      this.pendingOptions = {
        ...(this.pendingOptions ?? {}),
        limitStrength: false,
      };
    }

    return new Promise((resolve, reject) => {
      this.enqueueSearch({
        fen,
        depth: opts.depth ?? null,
        movetimeMs: opts.movetimeMs ?? 800,
        multiPV: 1,
        onComplete: (snap) => {
          if (useLimit) {
            this.applyOptionsNow({ limitStrength: false });
          }
          resolve(snap.bestMove ?? snap.lines[0]?.pvUci[0] ?? "");
        },
        onCancel: () => {
          if (useLimit && !this.active) {
            this.applyOptionsNow({ limitStrength: false });
          } else if (useLimit) {
            this.pendingOptions = { ...(this.pendingOptions ?? {}), limitStrength: false };
          }
          reject(new Error("Move search cancelled"));
        },
      });
    });
  }

  stop(): void {
    this.lastContinuousRequest = null;
    if (this.pending) {
      this.pending.onCancel?.();
      this.pending = null;
    }
    if (this.active) {
      this.active.superseded = true;
      if (!this.active.stopSent) {
        this.active.stopSent = true;
        this.send("stop");
      }
    }
    this.clearThrottle();
  }

  private enqueueSearch(req: {
    fen: string;
    depth: number | null;
    movetimeMs?: number | null;
    multiPV: number;
    onUpdate?: (snap: EngineSnapshot) => void;
    onComplete?: (snap: EngineSnapshot) => void;
    onCancel?: () => void;
  }): number {
    const id = ++this.searchSeq;
    const turn: "w" | "b" = req.fen.split(" ")[1] === "b" ? "b" : "w";
    const next: ActiveSearch = {
      id,
      fen: req.fen,
      turn,
      depth: req.depth,
      movetimeMs: req.movetimeMs,
      multiPV: req.multiPV,
      superseded: false,
      stopSent: false,
      linesByPv: new Map(),
      lastCompletedLines: [],
      sanCache: new Map(),
      maxDepth: 0,
      seldepth: 0,
      nodes: 0,
      nps: 0,
      hashfull: 0,
      onUpdate: req.onUpdate,
      onComplete: req.onComplete,
      onCancel: req.onCancel,
    };

    if (this.active) {
      // Fence out active search so zero stale info lines leak to UI
      this.active.superseded = true;
      if (this.pending) {
        this.pending.onCancel?.();
      }
      this.pending = next;
      if (!this.active.stopSent) {
        this.active.stopSent = true;
        this.send("stop");
      }
    } else {
      this.startSearch(next);
    }

    return id;
  }

  private startSearch(search: ActiveSearch): void {
    this.flushPendingOptions();
    this.active = search;
    this.clearThrottle();
    if (search.multiPV !== this.currentMultiPV) {
      this.currentMultiPV = search.multiPV;
      this.send(`setoption name MultiPV value ${search.multiPV}`);
    }
    this.send(`position fen ${search.fen}`);
    const hasDepth = search.depth !== null;
    const hasMovetime = search.movetimeMs !== undefined && search.movetimeMs !== null;
    if (hasDepth && hasMovetime) {
      this.send(`go depth ${search.depth} movetime ${search.movetimeMs}`);
    } else if (hasMovetime) {
      this.send(`go movetime ${search.movetimeMs}`);
    } else if (hasDepth) {
      this.send(`go depth ${search.depth}`);
    } else {
      this.send("go infinite");
    }
  }

  private handleUciLine(line: string): void {
    const best = parseBestMoveLine(line);
    if (best) {
      const finished = this.active;
      this.active = null;
      this.clearThrottle();
      if (finished && !finished.superseded) {
        const snap = this.buildSnapshot(finished, best.bestMove);
        finished.onUpdate?.(snap);
        finished.onComplete?.(snap);
      } else if (finished?.superseded) {
        finished.onCancel?.();
      }
      this.flushPendingOptions();
      if (this.pending) {
        const next = this.pending;
        this.pending = null;
        this.startSearch(next);
      }
      return;
    }

    const info: ParsedInfo | null = parseUciInfoLine(line);
    if (!info || !this.active || this.active.superseded) return;

    const s = this.active;
    if (info.depth > s.maxDepth) s.maxDepth = info.depth;
    if (info.seldepth !== undefined) s.seldepth = Math.max(s.seldepth, info.seldepth);
    if (info.nodes !== undefined) s.nodes = info.nodes;
    if (info.nps !== undefined) s.nps = info.nps;
    if (info.hashfull !== undefined) s.hashfull = info.hashfull;

    if (info.score && info.pv.length > 0) {
      const whiteScore = toWhitePerspective(info.score, s.turn);
      s.linesByPv.set(info.multipv, {
        multipv: info.multipv,
        depth: info.depth,
        seldepth: info.seldepth ?? info.depth,
        score: whiteScore,
        wdl: info.wdl,
        pvUci: info.pv,
      });

      // Snapshot a clean, consistent MultiPV set whenever all tracked PVs complete the same depth
      const currentValues = Array.from(s.linesByPv.values());
      if (
        currentValues.length >= Math.min(s.multiPV, Math.max(1, s.lastCompletedLines.length)) &&
        currentValues.every((v) => v.depth === info.depth)
      ) {
        s.lastCompletedLines = currentValues.sort((a, b) => a.multipv - b.multipv);
      }
    }

    if (s.onUpdate && !this.throttleTimer) {
      this.throttleTimer = setTimeout(() => {
        this.throttleTimer = null;
        if (this.active === s && !s.superseded) {
          s.onUpdate?.(this.buildSnapshot(s));
        }
      }, 40);
    }
  }

  private buildSnapshot(s: ActiveSearch, bestMove?: string): EngineSnapshot {
    const rawSorted = Array.from(s.linesByPv.values()).sort((a, b) => a.multipv - b.multipv);
    const seenFirstMoves = new Set<string>();
    const mergedRaw: RawEngineLine[] = [];

    const pushUnique = (list: RawEngineLine[]) => {
      for (const line of list) {
        if (mergedRaw.length >= s.multiPV) break;
        const first = line.pvUci[0];
        if (!first || seenFirstMoves.has(first)) continue;
        seenFirstMoves.add(first);
        mergedRaw.push(line);
      }
    };

    // 1. Authoritative lines from the deepest (newest) iteration first
    pushUnique(rawSorted.filter((l) => l.depth === s.maxDepth));
    // 2. Backfill remaining ranks in true rank order from the last completed depth pass
    pushUnique(s.lastCompletedLines);
    // 3. Fallback to any other partial-depth lines if no completed pass exists yet
    pushUnique(rawSorted);

    const lines: EngineLine[] = mergedRaw.map((raw, idx) => {
      const pvSlice = raw.pvUci.slice(0, 14);
      const cacheKey = pvSlice.join(" ");
      let pvSan = s.sanCache.get(cacheKey);
      if (!pvSan) {
        pvSan = uciLineToSan(s.fen, pvSlice);
        s.sanCache.set(cacheKey, pvSan);
      }
      return {
        ...raw,
        multipv: idx + 1,
        pvSan,
      };
    });

    return {
      fen: s.fen,
      depth: s.maxDepth,
      seldepth: s.seldepth,
      nodes: s.nodes,
      nps: s.nps,
      hashfull: s.hashfull,
      lines,
      bestMove,
      isFinal: bestMove !== undefined,
    };
  }

  private clearThrottle(): void {
    if (this.throttleTimer) {
      clearTimeout(this.throttleTimer);
      this.throttleTimer = null;
    }
  }

  private attachVisibilityListener(): void {
    if (typeof document === "undefined" || this.onVisibilityChangeBound) return;
    this.onVisibilityChangeBound = () => {
      if (document.visibilityState === "hidden") {
        if (this.active && this.lastContinuousRequest) {
          this.pausedByVisibility = true;
          this.active.superseded = true;
          if (!this.active.stopSent) {
            this.active.stopSent = true;
            this.send("stop");
          }
        }
      } else if (document.visibilityState === "visible" && this.pausedByVisibility) {
        this.pausedByVisibility = false;
        if (this.lastContinuousRequest) {
          const { fen, opts, onUpdate } = this.lastContinuousRequest;
          this.enqueueSearch({
            fen,
            depth: opts.depth,
            movetimeMs: opts.movetimeMs,
            multiPV: opts.multiPV,
            onUpdate,
          });
        }
      }
    };
    document.addEventListener("visibilitychange", this.onVisibilityChangeBound);
  }

  dispose(): void {
    this.clearThrottle();
    if (this.activeInitCancel) {
      const cancel = this.activeInitCancel;
      this.activeInitCancel = null;
      cancel();
    }
    if (typeof document !== "undefined" && this.onVisibilityChangeBound) {
      document.removeEventListener("visibilitychange", this.onVisibilityChangeBound);
      this.onVisibilityChangeBound = null;
    }
    if (this.worker) {
      try {
        this.send("quit");
      } catch {
        // ignore
      }
      this.worker.terminate();
      this.worker = null;
    }
    this.ready = false;
    this.active = null;
    this.pending = null;
    this.pendingOptions = null;
  }
}
