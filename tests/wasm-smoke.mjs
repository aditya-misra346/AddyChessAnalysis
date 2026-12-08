#!/usr/bin/env node
/**
 * Smoke test for compiled Stockfish 19 WASM bundles (simd / relaxed).
 * Usage: node tests/wasm-smoke.mjs [simd|relaxed]
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const variant = process.argv[2] || "simd";
const root = resolve(process.cwd());
const binPath = join(root, "public", "engine", "bin", `stockfish19-${variant}.js`);
const nnueDir = join(root, "public", "engine", "nnue");

const manifest = JSON.parse(readFileSync(join(nnueDir, "manifest.json"), "utf8"));
const nnueBuf = Buffer.concat(manifest.chunks.map((c) => readFileSync(join(nnueDir, c.name))));
if (nnueBuf.byteLength !== manifest.totalBytes) {
  throw new Error(`Reassembled NNUE byte mismatch: ${nnueBuf.byteLength} !== ${manifest.totalBytes}`);
}

const { default: createModule } = await import(pathToFileURL(binPath).href);

const lines = [];
let waiters = [];

function notifyWaiters(line) {
  lines.push(line);
  const remaining = [];
  for (const w of waiters) {
    if (w.predicate(line)) {
      w.resolve(line);
    } else {
      remaining.push(w);
    }
  }
  waiters = remaining;
}

function waitForLine(predicate, timeoutMs = 30000) {
  const existing = lines.find(predicate);
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout waiting for UCI output. Last 10 lines:\n${lines.slice(-10).join("\n")}`));
    }, timeoutMs);
    waiters.push({
      predicate,
      resolve: (line) => {
        clearTimeout(timer);
        resolve(line);
      },
    });
  });
}

const mod = await createModule({
  print: (text) => notifyWaiters(String(text)),
  printErr: (text) => console.error(`[wasm:${variant}:err]`, text),
});

mod.FS.writeFile("/nn-1a298aa575a0.nnue", new Uint8Array(nnueBuf));
mod.ccall("sf_init", null, [], []);

const send = (cmd) => mod.ccall("sf_command", null, ["string"], [cmd]);

send("uci");
await waitForLine((l) => l === "uciok");

send("setoption name EvalFile value /nn-1a298aa575a0.nnue");
send("setoption name UCI_ShowWDL value true");
send("setoption name Threads value 2");
send("isready");
await waitForLine((l) => l === "readyok");

// 1. Verify exact perft on startpos depth 4 = 197281
lines.length = 0;
send("position startpos");
send("go perft 4");
const perftLine = await waitForLine((l) => l.startsWith("Nodes searched:"));
if (!perftLine.includes("197281")) {
  throw new Error(`Expected perft 4 = 197281, got: ${perftLine}`);
}

// 2. Verify NNUE eval works with nn-1a298aa575a0.nnue
lines.length = 0;
send("eval");
const evalLine = await waitForLine((l) => l.includes("Final evaluation"));

// 3. Verify depth 10 search returns WDL + bestmove
lines.length = 0;
send("go depth 10");
const bestmoveLine = await waitForLine((l) => l.startsWith("bestmove "));
const wdlLine = lines.find((l) => l.includes(" wdl "));
if (!wdlLine) {
  throw new Error(`Expected WDL output during search, lines:\n${lines.join("\n")}`);
}

send("quit");
console.log(`[PASS:${variant}] ${perftLine} | ${evalLine.trim()} | ${bestmoveLine}`);
process.exit(0);
