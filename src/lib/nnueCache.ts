/**
 * Downloads Stockfish 19's chunked NNUE weights from same-origin CDN (or custom URL),
 * verifies full SHA-256 via WebCrypto, and caches permanently in IndexedDB.
 */

export interface NnueManifest {
  fileName: string;
  sha256: string;
  totalBytes: number;
  chunkCount: number;
  chunks: Array<{ name: string; bytes: number; sha256: string }>;
}

export interface LoadNnueOptions {
  baseUrl?: string;
  onProgress?: (pct: number, stage: string) => void;
  customFile?: File;
  fetchImpl?: typeof fetch;
  skipIndexedDb?: boolean;
}

const DB_NAME = "stockfish19-nnue-cache";
const STORE_NAME = "networks";
const EXPECTED_PREFIX = "1a298aa575a0";

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  let digest: ArrayBuffer;
  try {
    digest = await crypto.subtle.digest("SHA-256", copy.buffer);
  } catch {
    // Handle jsdom cross-realm ArrayBuffer in test environments
    const buf = typeof Buffer !== "undefined" ? Buffer.from(copy) : copy;
    digest = await crypto.subtle.digest("SHA-256", buf as BufferSource);
  }
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
  });
}

async function readFromIdb(key: string): Promise<Uint8Array | null> {
  if (typeof indexedDB === "undefined") return null;
  try {
    const db = await openCacheDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof Uint8Array) resolve(val);
        else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
        else resolve(null);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeToIdb(key: string, data: Uint8Array): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(data, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal: e.g. Safari Private Browsing quota restrictions
  }
}

export async function clearNnueCache(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}

export async function loadNnueWeights(opts: LoadNnueOptions = {}): Promise<Uint8Array> {
  const { onProgress, customFile, skipIndexedDb = false } = opts;
  const fetchFn = opts.fetchImpl ?? fetch;
  const baseUrl = (
    opts.baseUrl ??
    (typeof process !== "undefined" ? process.env.NEXT_PUBLIC_NNUE_BASE_URL : undefined) ??
    "/engine/nnue"
  ).replace(/\/$/, "");

  if (customFile) {
    onProgress?.(20, "Reading local NNUE file...");
    const buf = new Uint8Array(await customFile.arrayBuffer());
    onProgress?.(70, "Verifying SHA-256 integrity...");
    const hash = await sha256Hex(buf);
    if (!hash.startsWith(EXPECTED_PREFIX)) {
      throw new Error(
        `SHA-256 mismatch for local file: expected Stockfish 19 network (${EXPECTED_PREFIX}...), got ${hash.slice(0, 12)}`
      );
    }
    if (!skipIndexedDb) {
      await writeToIdb(hash, buf);
    }
    onProgress?.(100, "Loaded local NNUE weights");
    return buf;
  }

  onProgress?.(2, "Checking NNUE manifest...");
  const manifestRes = await fetchFn(`${baseUrl}/manifest.json`, { cache: "no-cache" });
  if (!manifestRes.ok) {
    throw new Error(`Failed to fetch NNUE manifest (HTTP ${manifestRes.status})`);
  }
  const manifest = (await manifestRes.json()) as NnueManifest;
  if (!manifest.sha256?.startsWith(EXPECTED_PREFIX)) {
    throw new Error(`Invalid NNUE manifest SHA-256 prefix: ${manifest.sha256}`);
  }

  if (!skipIndexedDb) {
    const cached = await readFromIdb(manifest.sha256);
    if (cached && cached.byteLength === manifest.totalBytes) {
      onProgress?.(100, "Loaded Stockfish 19 NNUE from browser cache");
      return cached;
    }
  }

  onProgress?.(5, "Downloading Stockfish 19 NNUE (94 MB, cached offline once)...");
  const perChunkReceived = new Array<number>(manifest.chunks.length).fill(0);

  const reportProgress = () => {
    const received = perChunkReceived.reduce((a, b) => a + b, 0);
    const pct = Math.min(92, Math.round(5 + (received / Math.max(1, manifest.totalBytes)) * 87));
    const mb = (received / (1024 * 1024)).toFixed(1);
    const totalMb = (manifest.totalBytes / (1024 * 1024)).toFixed(1);
    onProgress?.(pct, `Downloading Stockfish 19 NNUE: ${mb} / ${totalMb} MB`);
  };

  const chunkBuffers = await Promise.all(
    manifest.chunks.map(async (chunk, idx) => {
      const res = await fetchFn(`${baseUrl}/${chunk.name}`);
      if (!res.ok) {
        throw new Error(`Failed to download NNUE chunk ${chunk.name} (HTTP ${res.status})`);
      }

      if (res.body && typeof res.body.getReader === "function") {
        const reader = res.body.getReader();
        const parts: Uint8Array[] = [];
        let got = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            parts.push(value);
            got += value.byteLength;
            perChunkReceived[idx] = got;
            reportProgress();
          }
        }
        const merged = new Uint8Array(got);
        let offset = 0;
        for (const p of parts) {
          merged.set(p, offset);
          offset += p.byteLength;
        }
        if (merged.byteLength !== chunk.bytes) {
          throw new Error(
            `NNUE chunk ${chunk.name} truncated: expected ${chunk.bytes} bytes, got ${merged.byteLength}`
          );
        }
        return merged;
      }

      const arr = new Uint8Array(await res.arrayBuffer());
      perChunkReceived[idx] = arr.byteLength;
      reportProgress();
      if (arr.byteLength !== chunk.bytes) {
        throw new Error(
          `NNUE chunk ${chunk.name} size mismatch: expected ${chunk.bytes} bytes, got ${arr.byteLength}`
        );
      }
      return arr;
    })
  );

  onProgress?.(94, "Reassembling & verifying SHA-256...");
  const full = new Uint8Array(manifest.totalBytes);
  let offset = 0;
  for (const c of chunkBuffers) {
    full.set(c, offset);
    offset += c.byteLength;
  }

  const actualHash = await sha256Hex(full);
  if (actualHash !== manifest.sha256) {
    throw new Error(
      `NNUE SHA-256 verification mismatch: expected ${manifest.sha256.slice(0, 12)}, got ${actualHash.slice(0, 12)}`
    );
  }

  if (!skipIndexedDb) {
    onProgress?.(98, "Saving NNUE to offline browser cache...");
    await writeToIdb(manifest.sha256, full);
  }

  onProgress?.(100, "Stockfish 19 NNUE ready");
  return full;
}
