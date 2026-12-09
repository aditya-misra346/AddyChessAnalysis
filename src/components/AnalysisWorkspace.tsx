"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import {
  RotateCw,
  FileText,
  Sliders,
  Grid2X2,
  RotateCcw,
  Sparkles,
  Swords,
  ListTree,
  Trophy,
  X,
} from "lucide-react";
import {
  addMove,
  createTree,
  deleteFromNode,
  exportPgn,
  getMainlineIds,
  getPathToNode,
  goToEnd,
  goToNode,
  goToStart,
  importPgn,
  parseUciMove,
  promoteVariation,
  START_FEN,
  stepBack,
  stepForward,
  updateNodeAnnotation,
  type MoveTree,
} from "@/lib/moveTree";
import {
  EngineClient,
  getHardwarePreset,
  type EngineSnapshot,
  type EngineVariant,
  type HardwarePresetName,
} from "@/lib/engineClient";
import { clearNnueCache } from "@/lib/nnueCache";
import { lookupOpening } from "@/lib/ecoBook";
import { expectedPointsForSide, materialFromFen } from "@/lib/wdl";
import {
  classifyMove,
  detectMaterialSacrifice,
  summarizeReview,
  type ReviewSummary,
} from "@/lib/gameReview";
import { playChessSound } from "@/lib/sounds";
import { getGameOverInfo, type GameOverInfo } from "@/lib/gameStatus";
import { buildArrowsFromSnapshot, isSnapshotReadyForArrows } from "@/lib/engineArrows";
import { getMaterialBalance } from "@/lib/capturedPieces";
import { EvalBar } from "./EvalBar";
import { ChessBoardPanel, type BoardArrow, type BoardTheme } from "./ChessBoardPanel";
import { CapturedPiecesBar } from "./CapturedPiecesBar";
import { EngineLinesPanel } from "./EngineLinesPanel";
import { MoveTreePanel } from "./MoveTreePanel";
import { EvalGraph } from "./EvalGraph";
import { GameReviewPanel } from "./GameReviewPanel";
import { BoardEditorModal } from "./BoardEditorModal";
import { ImportExportModal } from "./ImportExportModal";
import { PlayEngineControls } from "./PlayEngineControls";
import { SettingsDrawer } from "./SettingsDrawer";
import { Tooltip } from "./Tooltip";

type RightTab = "analysis" | "review" | "play";

export function AnalysisWorkspace() {
  const [tree, setTree] = useState<MoveTree>(() => createTree(START_FEN));
  const [flipped, setFlipped] = useState(false);
  const [boardTheme, setBoardTheme] = useState<BoardTheme>("green");
  const [showArrows, setShowArrows] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [activeTab, setActiveTab] = useState<RightTab>("analysis");

  // Modals
  const [showImport, setShowImport] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Engine state
  const maxCores = typeof navigator !== "undefined" ? Math.min(16, navigator.hardwareConcurrency || 4) : 4;
  const [preset, setPreset] = useState<HardwarePresetName>("balanced");
  const [threads, setThreads] = useState(() => getHardwarePreset("balanced", maxCores).threads);
  const [hashMb, setHashMb] = useState(() => getHardwarePreset("balanced", maxCores).hashMb);
  const [depthCap, setDepthCap] = useState<number | null>(() => getHardwarePreset("balanced", maxCores).depthCap);
  const [maxTimeMs, setMaxTimeMs] = useState<number | null>(() => getHardwarePreset("balanced", maxCores).maxTimeMs);
  const [multiPV, setMultiPV] = useState(3);
  const [infiniteMode, setInfiniteMode] = useState(false);
  const [paused, setPaused] = useState(false);

  const [engineStatus, setEngineStatus] = useState<"loading" | "ready" | "error">("loading");
  const [progressPct, setProgressPct] = useState(0);
  const [progressStage, setProgressStage] = useState("Initializing AddyIntelligence...");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [variant, setVariant] = useState<EngineVariant>("simd");
  const [crossOriginIsolated, setCrossOriginIsolated] = useState(true);
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [lockedArrows, setLockedArrows] = useState<{
    fen: string;
    multiPV: number;
    arrows: BoardArrow[];
  } | null>(null);

  // PV hover preview FEN
  const [previewFen, setPreviewFen] = useState<string | null>(null);

  // Game Review state
  const [reviewRunning, setReviewRunning] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<{ done: number; total: number } | null>(null);
  const [reviewDepth, setReviewDepth] = useState(14);
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(null);
  const reviewCancelRef = useRef(false);

  // Retry Mistake drill state
  const [retryQueue, setRetryQueue] = useState<string[]>([]);
  const [retryFeedback, setRetryFeedback] = useState<string | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryModeNodeId = retryQueue[0] ?? null;

  // Play vs Engine state
  const [playActive, setPlayActive] = useState(false);
  const [playUserColor, setPlayUserColor] = useState<"w" | "b">("w");
  const [playElo, setPlayElo] = useState<number | null>(2000);
  const [engineThinking, setEngineThinking] = useState(false);
  const [playGameOver, setPlayGameOver] = useState<{ nodeId: string; info: GameOverInfo } | null>(null);
  const [gameOverDismissedNodeId, setGameOverDismissedNodeId] = useState<string | null>(null);

  const clientRef = useRef<EngineClient | null>(null);

  const currentNode = tree.nodes[tree.currentId] ?? tree.nodes[tree.rootId];
  const displayFen = previewFen ?? currentNode.fen;
  const currentTurn: "w" | "b" = currentNode.fen.split(" ")[1] === "b" ? "b" : "w";

  // Find latest known ECO opening along current path
  const currentOpening = useMemo(() => {
    const path = getPathToNode(tree, tree.currentId);
    for (let i = path.length - 1; i >= 0; i--) {
      const found = lookupOpening(path[i].fen);
      if (found) return found;
    }
    return null;
  }, [tree]);

  // Boot Stockfish 19 WASM engine
  const bootEngine = useCallback(
    async (customNnueFile?: File) => {
      setCrossOriginIsolated(typeof window === "undefined" ? true : Boolean(window.crossOriginIsolated));
      setEngineStatus("loading");
      setErrorMessage(null);
      setProgressPct(1);
      setProgressStage("Preparing AddyIntelligence...");

      if (!clientRef.current) {
        clientRef.current = new EngineClient({
          onError: (msg) => {
            setErrorMessage(msg);
            setEngineStatus("error");
          },
        });
      }

      try {
        const chosen = await clientRef.current.init({
          preset: { threads, hashMb, depthCap, maxTimeMs },
          multiPV,
          customNnueFile,
          onProgress: (pct, stage) => {
            setProgressPct(pct);
            setProgressStage(stage);
          },
        });
        setVariant(chosen);
        setEngineStatus("ready");
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/superseded/i.test(msg)) return;
        setEngineStatus("error");
        setErrorMessage(msg);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    bootEngine();
    return () => {
      clientRef.current?.dispose();
    };
  }, [bootEngine]);

  // Trigger continuous live analysis whenever position or settings change
  useEffect(() => {
    const client = clientRef.current;
    if (!client || engineStatus !== "ready") return;
    const hidePlayAnalysis = activeTab === "play" && !playGameOver && !getGameOverInfo(currentNode.fen);
    if (paused || reviewRunning || playActive || hidePlayAnalysis) {
      if (paused || playActive || hidePlayAnalysis) client.stop();
      return;
    }

    const fenToAnalyze = currentNode.fen;
    const nodeId = currentNode.id;
    const targetDepth = infiniteMode ? null : depthCap;
    const targetMaxTimeMs = infiniteMode ? null : maxTimeMs;

    let legalMoveCount = 3;
    // Check game over (checkmate / stalemate) before launching search
    try {
      const c = new Chess(fenToAnalyze);
      if (c.isGameOver()) {
        client.stop();
        setSnapshot(null);
        setLockedArrows(null);
        return;
      }
      legalMoveCount = c.moves().length;
    } catch {
      return;
    }

    const expectedLines = Math.max(1, Math.min(3, multiPV, legalMoveCount));

    client.analyzePosition(
      fenToAnalyze,
      { depth: targetDepth, movetimeMs: targetMaxTimeMs, multiPV },
      (snap) => {
        setSnapshot(snap);
        if (isSnapshotReadyForArrows(snap, fenToAnalyze, targetDepth, expectedLines)) {
          setLockedArrows((prev) => {
            if (prev && prev.fen === fenToAnalyze && prev.multiPV === multiPV) {
              return prev;
            }
            return {
              fen: fenToAnalyze,
              multiPV,
              arrows: buildArrowsFromSnapshot(snap),
            };
          });
        }
        if (snap.lines[0]) {
          setTree((prev) => {
            const node = prev.nodes[nodeId];
            if (!node || node.fen !== fenToAnalyze) return prev;
            if (node.classification) return prev; // keep Game Review annotations intact
            return updateNodeAnnotation(prev, nodeId, {
              evalScore: snap.lines[0].score,
              wdl: snap.lines[0].wdl,
              bestMoveUci: snap.lines[0].pvUci[0],
            });
          });
        }
      }
    );
  }, [
    currentNode.id,
    currentNode.fen,
    engineStatus,
    paused,
    reviewRunning,
    playActive,
    activeTab,
    playGameOver,
    infiniteMode,
    depthCap,
    maxTimeMs,
    multiPV,
  ]);

  // Play vs Engine turn & game-over handler
  useEffect(() => {
    const client = clientRef.current;
    if (!playActive || !client || engineStatus !== "ready" || reviewRunning) return;

    // Check game over FIRST on BOTH user's and Stockfish's turns so player checkmate is always caught!
    const over = getGameOverInfo(currentNode.fen, {
      playMode: true,
      userColor: playUserColor,
    });
    if (over) {
      setPlayActive(false);
      setEngineThinking(false);
      setPlayGameOver({ nodeId: currentNode.id, info: over });
      setGameOverDismissedNodeId(null);
      if (soundEnabled) playChessSound("end");
      return;
    }

    if (currentTurn === playUserColor) return;

    let cancelled = false;
    setEngineThinking(true);
    client
      .getBestMove(currentNode.fen, { movetimeMs: 750, elo: playElo })
      .then((uci) => {
        if (cancelled || !uci || uci === "(none)") return;
        setTree((prev) => {
          const next = addMove(prev, uci);
          if (soundEnabled && next.currentId !== prev.currentId) {
            const nc = new Chess(next.nodes[next.currentId].fen);
            if (nc.isGameOver()) playChessSound("end");
            else if (nc.inCheck()) playChessSound("check");
            else playChessSound("move");
          }
          return next;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setEngineThinking(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    playActive,
    playUserColor,
    playElo,
    currentNode.id,
    currentNode.fen,
    currentTurn,
    engineStatus,
    reviewRunning,
    soundEnabled,
  ]);

  // Handle user board move (supports normal analysis + Retry Mistake drill)
  const handleUserMove = useCallback(
    (from: string, to: string, promotion?: string): boolean => {
      setPreviewFen(null);
      const uci = `${from}${to}${promotion ?? ""}`;

      if (retryModeNodeId) {
        const mistakeNode = tree.nodes[retryModeNodeId];
        const parentNode = mistakeNode?.parentId ? tree.nodes[mistakeNode.parentId] : null;
        if (parentNode && mistakeNode) {
          if (uci === parentNode.bestMoveUci) {
            setRetryFeedback(`Great find! ${uci} was AddyIntelligence's top choice.`);
            setTree((prev) => addMove(prev, uci));
            const remaining = retryQueue.slice(1);
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            if (remaining.length > 0) {
              const nextId = remaining[0];
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                setRetryQueue(remaining);
                setRetryFeedback("Next mistake — find the best continuation!");
                setTree((prev) => {
                  const nextNode = prev.nodes[nextId];
                  return nextNode?.parentId ? goToNode(prev, nextNode.parentId) : prev;
                });
              }, 1100);
            } else {
              retryTimerRef.current = setTimeout(() => {
                retryTimerRef.current = null;
                setRetryQueue([]);
                setRetryFeedback(null);
              }, 1200);
            }
            return true;
          } else if (uci === mistakeNode.uci) {
            setRetryFeedback("That was the original mistake played in the game — try another move!");
            return false;
          } else {
            setRetryFeedback(
              `Not the top move (AddyIntelligence preferred ${parentNode.bestMoveUci ?? "a stronger line"}). Try again!`
            );
            return false;
          }
        }
      }

      const next = addMove(tree, uci);
      if (next.currentId === tree.currentId) return false;
      setTree(next);
      return true;
    },
    [tree, retryModeNodeId, retryQueue]
  );

  // Full local Game Review pass
  const handleStartReview = async () => {
    const client = clientRef.current;
    if (!client || engineStatus !== "ready") return;
    const mainlineIds = getMainlineIds(tree);
    if (mainlineIds.length < 2) return;

    reviewCancelRef.current = false;
    setReviewRunning(true);
    setPlayActive(false);
    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    setRetryQueue([]);
    setReviewProgress({ done: 0, total: mainlineIds.length });

    let workingTree = tree;
    const evalsById = new Map<string, EngineSnapshot>();

    try {
      for (let i = 0; i < mainlineIds.length; i++) {
        if (reviewCancelRef.current) break;
        const id = mainlineIds[i];
        const node = workingTree.nodes[id];
        const c = new Chess(node.fen);
        if (!c.isGameOver()) {
          const snap = await client.evaluateOnce(node.fen, reviewDepth, 2);
          evalsById.set(id, snap);
        }
        setReviewProgress({ done: i + 1, total: mainlineIds.length });
      }

      if (!reviewCancelRef.current) {
        let prevOpponentErred = false;
        for (let i = 1; i < mainlineIds.length; i++) {
          const prevId = mainlineIds[i - 1];
          const curId = mainlineIds[i];
          const prevNode = workingTree.nodes[prevId];
          const curNode = workingTree.nodes[curId];
          const mover: "w" | "b" = curNode.color;

          const beforeSnap = evalsById.get(prevId);
          const afterSnap = evalsById.get(curId);
          const bestLine = beforeSnap?.lines[0];
          const secondLine = beforeSnap?.lines[1];
          const afterLine = afterSnap?.lines[0];

          const matBefore = materialFromFen(prevNode.fen);
          const matAfter = materialFromFen(curNode.fen);

          const beforeScore = bestLine?.score ?? { type: "cp" as const, value: 0 };
          let afterScore = afterLine?.score;
          if (!afterScore) {
            const c = new Chess(curNode.fen);
            if (c.isCheckmate()) {
              afterScore = { type: "mate", value: mover === "w" ? 1 : -1 };
            } else {
              afterScore = { type: "cp", value: 0 };
            }
          }

          const beforeWdlWhite = bestLine?.wdl
            ? (prevNode.fen.split(" ")[1] === "w"
                ? bestLine.wdl
                : ([bestLine.wdl[2], bestLine.wdl[1], bestLine.wdl[0]] as [number, number, number]))
            : undefined;
          const afterWdlWhite = afterLine?.wdl
            ? (curNode.fen.split(" ")[1] === "w"
                ? afterLine.wdl
                : ([afterLine.wdl[2], afterLine.wdl[1], afterLine.wdl[0]] as [number, number, number]))
            : undefined;

          const epBeforeBest = expectedPointsForSide(beforeScore, mover, beforeWdlWhite, matBefore);
          const epAfterPlayed = expectedPointsForSide(afterScore, mover, afterWdlWhite, matAfter);
          const epSecond = secondLine
            ? expectedPointsForSide(secondLine.score, mover, undefined, matBefore)
            : undefined;

          const isBook = curNode.ply <= 20 && Boolean(lookupOpening(curNode.fen));
          const isBestMove = bestLine?.pvUci[0] === curNode.uci;
          const isSacrifice = !isBook && detectMaterialSacrifice(prevNode.fen, curNode.uci);
          const allowedForcedMate =
            afterScore.type === "mate" &&
            ((mover === "w" && afterScore.value < 0) || (mover === "b" && afterScore.value > 0));

          const classification = classifyMove({
            isBook,
            isBestMove,
            epBeforeBest,
            epAfterPlayed,
            epBeforeSecondBest: epSecond,
            isSacrifice,
            opponentJustErred: prevOpponentErred,
            allowedForcedMate,
          });
          const epLoss = Math.max(0, epBeforeBest - epAfterPlayed);

          prevOpponentErred =
            classification === "mistake" || classification === "blunder" || classification === "miss";

          if (bestLine) {
            workingTree = updateNodeAnnotation(workingTree, prevId, {
              evalScore: beforeScore,
              wdl: bestLine.wdl,
              bestMoveUci: bestLine.pvUci[0],
            });
          }
          workingTree = updateNodeAnnotation(workingTree, curId, {
            evalScore: afterScore,
            wdl: afterLine?.wdl,
            bestMoveUci: afterLine?.pvUci[0],
            classification,
            epLoss,
          });
        }

        const reviewedNodes = mainlineIds.map((id) => workingTree.nodes[id]);
        setTree(workingTree);
        setReviewSummary(summarizeReview(reviewedNodes));
      }
    } catch {
      // cancelled
    } finally {
      setReviewRunning(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPreviewFen(null);
        setTree((t) => stepBack(t));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setPreviewFen(null);
        setTree((t) => stepForward(t));
      } else if (e.key === "Home") {
        e.preventDefault();
        setPreviewFen(null);
        setTree((t) => goToStart(t));
      } else if (e.key === "End") {
        e.preventDefault();
        setPreviewFen(null);
        setTree((t) => goToEnd(t));
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFlipped((v) => !v);
      } else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const currentGameOver = useMemo(() => {
    if (playGameOver && playGameOver.nodeId === currentNode.id) {
      return playGameOver.info;
    }
    return getGameOverInfo(currentNode.fen);
  }, [playGameOver, currentNode.id, currentNode.fen]);

  // Hide the Eval Bar, engine arrows/lines, and eval graph on the Play tab while setting up or playing;
  // show them on Analysis/Review tabs and once a Play game has ended so the user can analyze it.
  const isPlayGameFinished = Boolean(playGameOver || currentGameOver);
  const showEvalBar = !playActive && (activeTab !== "play" || isPlayGameFinished);

  // Only display finalized engine arrows (Green = #1 Best, Yellow = #2 Second Best, Black = #3 Third Best)
  // so arrows never flicker or switch while AddyIntelligence is still calculating.
  const engineArrows: BoardArrow[] = useMemo(() => {
    if (!showArrows || !showEvalBar || playActive || retryModeNodeId) return [];
    if (!lockedArrows || lockedArrows.fen !== currentNode.fen || lockedArrows.multiPV !== multiPV) {
      return [];
    }
    return lockedArrows.arrows;
  }, [showArrows, showEvalBar, playActive, retryModeNodeId, lockedArrows, currentNode.fen, multiPV]);

  const isAnalyzingArrows =
    engineStatus === "ready" &&
    showEvalBar &&
    !paused &&
    !reviewRunning &&
    !playActive &&
    !currentGameOver &&
    (!lockedArrows || lockedArrows.fen !== currentNode.fen || lockedArrows.multiPV !== multiPV);

  const activeEvalScore =
    (currentGameOver?.reason === "checkmate" && currentGameOver.winner
      ? ({ type: "mate", value: currentGameOver.winner === "w" ? 1 : -1 } as const)
      : null) ??
    (snapshot?.fen === currentNode.fen ? snapshot.lines[0]?.score : null) ??
    currentNode.evalScore ??
    null;
  const activeWdl =
    (snapshot?.fen === currentNode.fen ? snapshot.lines[0]?.wdl : undefined) ?? currentNode.wdl;

  const materialBalance = useMemo(() => getMaterialBalance(displayFen), [displayFen]);
  const displayTurn: "w" | "b" = displayFen.split(" ")[1] === "b" ? "b" : "w";
  const topSide: "w" | "b" = flipped ? "w" : "b";
  const bottomSide: "w" | "b" = flipped ? "b" : "w";
  const isPlayDisplay = activeTab === "play" || playActive || Boolean(playGameOver);
  const getSideLabel = (side: "w" | "b") => {
    if (isPlayDisplay) {
      if (side === playUserColor) return side === "w" ? "You (White)" : "You (Black)";
      return playElo === null ? "AddyIntelligence (Max)" : `AddyIntelligence (${playElo})`;
    }
    return side === "w" ? "White" : "Black";
  };
  const boardWidthClass = showEvalBar
    ? "flex-1 max-w-[min(calc(100vw-4.25rem),64dvh,640px)] lg:max-w-[min(70dvh,660px)]"
    : "flex-1 max-w-[min(calc(100vw-1rem),66dvh,660px)] lg:max-w-[min(70dvh,660px)]";

  const applyPreset = (p: HardwarePresetName) => {
    setPreset(p);
    const cfg = getHardwarePreset(p, maxCores);
    setThreads(cfg.threads);
    setHashMb(cfg.hashMb);
    setDepthCap(cfg.depthCap);
    setMaxTimeMs(cfg.maxTimeMs);
    setInfiniteMode(cfg.depthCap === null);
    clientRef.current?.setOptions({ threads: cfg.threads, hashMb: cfg.hashMb });
  };

  return (
    <div className="flex-1 flex flex-col bg-[#161512] text-neutral-100">
      {/* Top Navbar */}
      <header className="relative z-40 border-b border-neutral-800 bg-neutral-950/90 text-neutral-100 px-2.5 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <img src="/icon.svg" alt="AddyChessAnalysis" className="w-8 h-8 rounded shrink-0" />
          <div className="truncate">
            <h1 className="text-base sm:text-xl font-black tracking-tight leading-tight truncate">
              AddyChessAnalysis
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <Tooltip
            title="Import / Export PGN & FEN"
            description="Paste a game to analyze or copy your current position and moves."
            align="right"
          >
            <button
              type="button"
              onClick={() => setShowImport(true)}
              aria-label="Import or Export PGN and FEN"
              className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-sm font-bold inline-flex items-center justify-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              <span className="hidden sm:inline">PGN / FEN</span>
            </button>
          </Tooltip>

          <Tooltip
            title="Board Editor"
            description="Place pieces freely to set up custom puzzles or endgame positions."
            align="right"
          >
            <button
              type="button"
              onClick={() => setShowEditor(true)}
              aria-label="Open Board Editor"
              className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-sm font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Grid2X2 className="w-4 h-4 text-sky-400" />
              <span className="hidden sm:inline">Editor</span>
            </button>
          </Tooltip>

          <Tooltip
            title="Flip Board (F)"
            description="Rotate the board to view from White's or Black's perspective."
            align="right"
          >
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              aria-label="Flip Board"
              className="min-h-[36px] min-w-[36px] p-1.5 rounded bg-neutral-800 hover:bg-neutral-700 inline-flex items-center justify-center"
            >
              <RotateCw className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip
            title="Reset Board"
            description="Clear all moves and start fresh from the opening position."
            align="right"
          >
            <button
              type="button"
              onClick={() => {
                setTree(createTree(START_FEN));
                setReviewSummary(null);
                if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                setRetryQueue([]);
                setPlayActive(false);
                setPlayGameOver(null);
                setGameOverDismissedNodeId(null);
              }}
              aria-label="Reset to Starting Position"
              className="min-h-[36px] min-w-[36px] p-1.5 rounded bg-neutral-800 hover:bg-neutral-700 inline-flex items-center justify-center"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </Tooltip>

          <Tooltip
            title="Engine & Board Settings"
            description="Adjust CPU threads, engine lines, board colors, and sound effects."
            align="right"
          >
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              aria-label="Engine and Board Settings"
              className="min-h-[36px] min-w-[36px] px-2.5 sm:px-3 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-600/40 text-emerald-300 text-sm font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </Tooltip>
        </div>
      </header>

      {/* Main Responsive Analysis Workspace (Phone -> Tablet -> Desktop -> Ultrawide) */}
      <main className="flex-1 max-w-[1360px] w-full mx-auto px-2 sm:px-4 py-2 sm:py-3 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_390px] xl:grid-cols-[minmax(0,1fr)_410px] gap-3 sm:gap-4 items-start">
        {/* Left/Center: Top Captured Bar + [Eval Bar + Board] + Bottom Captured Bar */}
        <div className="flex flex-col items-center w-full gap-1.5">
          {/* Top Player + Captured Pieces Bar */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 w-full">
            {showEvalBar && <div className="w-11 sm:w-12 shrink-0" aria-hidden="true" />}
            <div className={boardWidthClass}>
              <CapturedPiecesBar
                side={topSide}
                label={getSideLabel(topSide)}
                captured={topSide === "w" ? materialBalance.white.captured : materialBalance.black.captured}
                advantage={topSide === "w" ? materialBalance.white.advantage : materialBalance.black.advantage}
                isTurn={!currentGameOver && displayTurn === topSide}
              />
            </div>
          </div>

          {/* Eval Bar (hidden during active Play game) + Chessboard Row */}
          <div className="flex items-stretch justify-center gap-1.5 sm:gap-2 w-full">
            {showEvalBar && (
              <div className="flex shrink-0">
                <EvalBar
                  score={activeEvalScore}
                  wdl={activeWdl}
                  turn={currentTurn}
                  flipped={flipped}
                />
              </div>
            )}
            <div className={`relative ${boardWidthClass}`}>
              <ChessBoardPanel
                fen={displayFen}
                flipped={flipped}
                theme={boardTheme}
                lastMove={
                  !previewFen && currentNode.from && currentNode.to
                    ? { from: currentNode.from, to: currentNode.to }
                    : undefined
                }
                classification={!previewFen ? currentNode.classification : undefined}
                engineArrows={previewFen ? [] : engineArrows}
                onMove={handleUserMove}
                interactive={!reviewRunning && (!playActive || currentTurn === playUserColor)}
                soundEnabled={soundEnabled}
              />

              {/* Game Over Banner Overlay (Checkmate / Stalemate / Draw) */}
              {currentGameOver && !previewFen && gameOverDismissedNodeId !== currentNode.id && (
                <div
                  role="status"
                  data-testid="game-over-banner"
                  className="absolute inset-0 z-30 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 rounded-md"
                >
                  <div className="bg-neutral-900/95 border border-neutral-700 rounded-xl p-4 sm:p-5 max-w-xs w-full text-center shadow-2xl space-y-3 relative">
                    <button
                      type="button"
                      onClick={() => setGameOverDismissedNodeId(currentNode.id)}
                      aria-label="Dismiss game over message"
                      className="absolute top-2.5 right-2.5 text-neutral-400 hover:text-white p-1 rounded"
                    >
                      <X className="w-4 h-4" />
                    </button>

                    <div
                      className={`w-11 h-11 mx-auto rounded-full flex items-center justify-center ${
                        currentGameOver.tone === "win"
                          ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                          : currentGameOver.tone === "loss"
                            ? "bg-red-500/20 text-red-400 border border-red-500/40"
                            : "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                      }`}
                    >
                      <Trophy className="w-5 h-5" />
                    </div>

                    <div className="space-y-1">
                      <h2 className="text-base font-extrabold text-neutral-100">
                        {currentGameOver.title}
                      </h2>
                      <p className="text-xs text-neutral-300">{currentGameOver.subtitle}</p>
                    </div>

                    <div className="flex flex-col gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setGameOverDismissedNodeId(currentNode.id);
                          setActiveTab("review");
                          handleStartReview();
                        }}
                        className="w-full py-2 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        Review Game
                      </button>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTree(createTree(START_FEN));
                            setReviewSummary(null);
                            setPlayGameOver(null);
                            setGameOverDismissedNodeId(null);
                            if (activeTab === "play") setPlayActive(true);
                          }}
                          className="py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-200 text-xs font-semibold"
                        >
                          New Game
                        </button>
                        <button
                          type="button"
                          onClick={() => setGameOverDismissedNodeId(currentNode.id)}
                          className="py-1.5 rounded-md bg-neutral-800 hover:bg-neutral-700 text-neutral-300 text-xs font-medium"
                        >
                          Inspect Board
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bottom Player + Captured Pieces Bar */}
          <div className="flex items-center justify-center gap-1.5 sm:gap-2 w-full">
            {showEvalBar && <div className="w-11 sm:w-12 shrink-0" aria-hidden="true" />}
            <div className={boardWidthClass}>
              <CapturedPiecesBar
                side={bottomSide}
                label={getSideLabel(bottomSide)}
                captured={bottomSide === "w" ? materialBalance.white.captured : materialBalance.black.captured}
                advantage={bottomSide === "w" ? materialBalance.white.advantage : materialBalance.black.advantage}
                isTurn={!currentGameOver && displayTurn === bottomSide}
              />
            </div>
          </div>
        </div>

        {/* Right: Tabbed Engine, Move Tree, Eval Graph, Game Review & Play */}
        <div className="space-y-3 w-full max-w-[640px] mx-auto lg:max-w-none">
          {/* Panel Mode Tabs */}
          <div className="grid grid-cols-3 bg-neutral-900 border border-neutral-800 rounded-lg p-1 text-sm font-bold">
            <Tooltip
              title="Analysis Mode"
              description="Explore moves freely with live lines, arrows, and evaluation graph."
              align="left"
              className="w-full"
            >
              <button
                type="button"
                onClick={() => setActiveTab("analysis")}
                className={`w-full py-2 rounded inline-flex items-center justify-center gap-1.5 transition ${
                  activeTab === "analysis"
                    ? "bg-neutral-800 text-emerald-400 shadow"
                    : "text-neutral-300 hover:text-white"
                }`}
              >
                <ListTree className="w-4 h-4" /> Analysis
              </button>
            </Tooltip>
            <Tooltip
              title="Game Review"
              description="Grade every move for accuracy, blunders, and brilliant plays."
              align="center"
              className="w-full"
            >
              <button
                type="button"
                onClick={() => setActiveTab("review")}
                className={`w-full py-2 rounded inline-flex items-center justify-center gap-1.5 transition ${
                  activeTab === "review"
                    ? "bg-neutral-800 text-emerald-400 shadow"
                    : "text-neutral-300 hover:text-white"
                }`}
              >
                <Sparkles className="w-4 h-4" /> Review
              </button>
            </Tooltip>
            <Tooltip
              title="Play vs AddyIntelligence"
              description="Play a game from this position as White or Black at any rating."
              align="right"
              className="w-full"
            >
              <button
                type="button"
                onClick={() => setActiveTab("play")}
                className={`w-full py-2 rounded inline-flex items-center justify-center gap-1.5 transition ${
                  activeTab === "play"
                    ? "bg-neutral-800 text-amber-400 shadow"
                    : "text-neutral-300 hover:text-white"
                }`}
              >
                <Swords className="w-4 h-4" /> Play
              </button>
            </Tooltip>
          </div>

          {(showEvalBar || engineStatus !== "ready") && (
            <EngineLinesPanel
              status={engineStatus}
              progressPct={progressPct}
              progressStage={progressStage}
              errorMessage={errorMessage}
              crossOriginIsolated={crossOriginIsolated}
              variant={variant}
              snapshot={snapshot?.fen === currentNode.fen ? snapshot : null}
              isAnalyzing={isAnalyzingArrows}
              paused={paused}
              infiniteMode={infiniteMode}
              depthCap={depthCap}
              onTogglePause={() => setPaused((p) => !p)}
              onToggleInfinite={() => setInfiniteMode((m) => !m)}
              onClickPvMove={(pvUci, idx) => {
                setPreviewFen(null);
                setTree((prev) => {
                  let next = prev;
                  for (let i = 0; i <= idx; i++) {
                    next = addMove(next, pvUci[i]);
                  }
                  return next;
                });
              }}
              onHoverPvMove={(pvUci, idx) => {
                if (!pvUci || idx < 0) {
                  setPreviewFen(null);
                  return;
                }
                try {
                  const c = new Chess(currentNode.fen);
                  for (let i = 0; i <= idx; i++) {
                    const p = parseUciMove(pvUci[i]);
                    if (!p || !c.move(p)) break;
                  }
                  setPreviewFen(c.fen());
                } catch {
                  setPreviewFen(null);
                }
              }}
              onRetryInit={async () => {
                await clearNnueCache();
                bootEngine();
              }}
              onUploadCustomNnue={(file) => bootEngine(file)}
            />
          )}

          {activeTab === "review" && (
            <GameReviewPanel
              engineReady={engineStatus === "ready"}
              reviewRunning={reviewRunning}
              reviewProgress={reviewProgress}
              reviewDepth={reviewDepth}
              summary={reviewSummary}
              retryModeNodeId={retryModeNodeId}
              retryFeedback={retryFeedback}
              onChangeReviewDepth={setReviewDepth}
              onStartReview={handleStartReview}
              onCancelReview={() => {
                reviewCancelRef.current = true;
                clientRef.current?.stop();
                setReviewRunning(false);
              }}
              onStartRetryMistake={(nodeId) => {
                const node = tree.nodes[nodeId];
                if (!node?.parentId) return;
                if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                const queue = reviewSummary?.mistakeNodeIds ?? [nodeId];
                setRetryQueue(queue);
                setRetryFeedback("Find the best move for this position!");
                setTree((prev) => goToNode(prev, node.parentId!));
              }}
              onExitRetryMode={() => {
                if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                setRetryQueue([]);
                setRetryFeedback(null);
              }}
            />
          )}

          {activeTab === "play" && (
            <PlayEngineControls
              active={playActive}
              userColor={playUserColor}
              elo={playElo}
              engineThinking={engineThinking}
              engineReady={engineStatus === "ready"}
              gameOver={currentGameOver}
              onChangeUserColor={setPlayUserColor}
              onChangeElo={setPlayElo}
              onToggleActive={() => {
                setPlayGameOver(null);
                setGameOverDismissedNodeId(null);
                if (playActive) {
                  setPlayActive(false);
                  setActiveTab("analysis");
                } else {
                  setPlayActive(true);
                }
              }}
            />
          )}

          {showEvalBar && (
            <EvalGraph
              tree={tree}
              onSelectNode={(id) => {
                setPreviewFen(null);
                setTree((t) => goToNode(t, id));
              }}
            />
          )}

          <MoveTreePanel
            tree={tree}
            opening={currentOpening}
            onSelectNode={(id) => {
              setPreviewFen(null);
              setTree((t) => goToNode(t, id));
            }}
            onStepStart={() => {
              setPreviewFen(null);
              setTree((t) => goToStart(t));
            }}
            onStepBack={() => {
              setPreviewFen(null);
              setTree((t) => stepBack(t));
            }}
            onStepForward={() => {
              setPreviewFen(null);
              setTree((t) => stepForward(t));
            }}
            onStepEnd={() => {
              setPreviewFen(null);
              setTree((t) => goToEnd(t));
            }}
            onPromoteVariation={(id) => setTree((t) => promoteVariation(t, id))}
            onDeleteFromNode={(id) => setTree((t) => deleteFromNode(t, id))}
          />

          <div className="text-xs font-semibold text-neutral-400 flex justify-between px-1">
            <span>Shortcuts: ←/→ step · Home/End · F flip · Space pause · Right-drag arrows</span>
          </div>
        </div>
      </main>

      {/* Modals & Drawer */}
      {showImport && (
        <ImportExportModal
          currentFen={currentNode.fen}
          currentPgn={exportPgn(tree)}
          onImportPgn={(pgn) => {
            setTree(importPgn(pgn));
            setReviewSummary(null);
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            setRetryQueue([]);
          }}
          onImportFen={(fen) => {
            setTree(createTree(fen));
            setReviewSummary(null);
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            setRetryQueue([]);
          }}
          onClose={() => setShowImport(false)}
        />
      )}

      {showEditor && (
        <BoardEditorModal
          initialFen={currentNode.fen}
          onApplyFen={(fen) => {
            setTree(createTree(fen));
            setReviewSummary(null);
            if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
            setRetryQueue([]);
          }}
          onClose={() => setShowEditor(false)}
        />
      )}

      {showSettings && (
        <SettingsDrawer
          preset={preset}
          threads={threads}
          maxCores={maxCores}
          hashMb={hashMb}
          multiPV={multiPV}
          showArrows={showArrows}
          soundEnabled={soundEnabled}
          boardTheme={boardTheme}
          onSelectPreset={applyPreset}
          onChangeThreads={(t) => {
            setThreads(t);
            clientRef.current?.setOptions({ threads: t });
          }}
          onChangeHashMb={(mb) => {
            setHashMb(mb);
            clientRef.current?.setOptions({ hashMb: mb });
          }}
          onChangeMultiPV={(n) => {
            setMultiPV(n);
            clientRef.current?.setOptions({ multiPV: n });
          }}
          onToggleArrows={() => setShowArrows((a) => !a)}
          onToggleSound={() => setSoundEnabled((s) => !s)}
          onChangeBoardTheme={setBoardTheme}
          onClearNnueCache={async () => {
            await clearNnueCache();
            bootEngine();
          }}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}
