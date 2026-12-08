#!/usr/bin/env node
/**
 * Fetches Stockfish 19's unified NNUE network (nn-1a298aa575a0.nnue),
 * verifies its SHA-256 prefix, and splits it into 4 CDN-friendly chunks
 * inside public/engine/nnue/ (gitignored) with a manifest.json.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_NNUE_FILE = "nn-1a298aa575a0.nnue";
export const EXPECTED_HASH_PREFIX = "1a298aa575a0";
export const DEFAULT_CHUNK_COUNT = 4;

const DOWNLOAD_URLS = [
  `https://data.stockfishchess.org/nn/${DEFAULT_NNUE_FILE}`,
  `https://tests.stockfishchess.org/api/nn/${DEFAULT_NNUE_FILE}`,
  `https://media.githubusercontent.com/media/official-stockfish/networks/master/${DEFAULT_NNUE_FILE}`,
];

export function verifyNnueHash(buf, expectedPrefix = EXPECTED_HASH_PREFIX) {
  const hash = createHash("sha256").update(buf).digest("hex");
  if (!hash.startsWith(expectedPrefix)) {
    throw new Error(
      `NNUE SHA-256 verification failed: expected prefix "${expectedPrefix}", got "${hash.slice(0, 16)}..."`
    );
  }
  return hash;
}

export async function splitBufferToChunks(
  buf,
  chunkCount = DEFAULT_CHUNK_COUNT,
  outDir,
  fileName = DEFAULT_NNUE_FILE
) {
  mkdirSync(outDir, { recursive: true });
  const fullHash = createHash("sha256").update(buf).digest("hex");
  const base = fileName.replace(/\.nnue$/i, "");
  const totalBytes = buf.byteLength;
  const chunkSize = Math.ceil(totalBytes / chunkCount);
  const chunks = [];

  for (let i = 0; i < chunkCount; i++) {
    const start = i * chunkSize;
    const end = Math.min(start + chunkSize, totalBytes);
    const slice = buf.subarray(start, end);
    const name = `${base}.part${i}`;
    const chunkHash = createHash("sha256").update(slice).digest("hex");
    writeFileSync(join(outDir, name), slice);
    chunks.push({ name, bytes: slice.byteLength, sha256: chunkHash });
  }

  const manifest = {
    fileName,
    sha256: fullHash,
    totalBytes,
    chunkCount,
    chunks,
  };
  writeFileSync(join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

function isExistingManifestValid(outDir) {
  const manifestPath = join(outDir, "manifest.json");
  if (!existsSync(manifestPath)) return false;
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (
      manifest.fileName !== DEFAULT_NNUE_FILE ||
      !manifest.sha256?.startsWith(EXPECTED_HASH_PREFIX) ||
      !Array.isArray(manifest.chunks) ||
      manifest.chunks.length !== DEFAULT_CHUNK_COUNT
    ) {
      return false;
    }
    let total = 0;
    for (const chunk of manifest.chunks) {
      const p = join(outDir, chunk.name);
      if (!existsSync(p)) return false;
      const st = statSync(p);
      if (st.size !== chunk.bytes) return false;
      total += st.size;
    }
    return total === manifest.totalBytes;
  } catch {
    return false;
  }
}

async function downloadNnue() {
  let lastErr;
  for (const url of DOWNLOAD_URLS) {
    try {
      console.log(`[fetch-nnue] Downloading ${DEFAULT_NNUE_FILE} from ${url}...`);
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const arrBuf = await res.arrayBuffer();
      const buf = new Uint8Array(arrBuf);
      verifyNnueHash(buf, EXPECTED_HASH_PREFIX);
      return buf;
    } catch (err) {
      lastErr = err;
      console.warn(`[fetch-nnue] Failed from ${url}: ${err.message}`);
    }
  }
  throw new Error(`[fetch-nnue] Unable to download ${DEFAULT_NNUE_FILE}: ${lastErr?.message}`);
}

async function main() {
  const scriptDir = dirname(fileURLToPath(import.meta.url));
  const rootDir = resolve(scriptDir, "..");
  const outDir = join(rootDir, "public", "engine", "nnue");

  if (isExistingManifestValid(outDir)) {
    console.log(`[fetch-nnue] Valid cached NNUE chunks already present in ${outDir}`);
    return;
  }

  const localOverride = join(rootDir, DEFAULT_NNUE_FILE);
  let buf;
  if (existsSync(localOverride)) {
    console.log(`[fetch-nnue] Using local ${localOverride}`);
    buf = new Uint8Array(readFileSync(localOverride));
    verifyNnueHash(buf, EXPECTED_HASH_PREFIX);
  } else {
    buf = await downloadNnue();
  }

  const manifest = await splitBufferToChunks(buf, DEFAULT_CHUNK_COUNT, outDir, DEFAULT_NNUE_FILE);
  console.log(
    `[fetch-nnue] Ready: ${manifest.fileName} (${manifest.totalBytes} bytes, sha256=${manifest.sha256.slice(0, 12)}) split into ${manifest.chunkCount} chunks.`
  );
}

const isCli =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isCli) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
