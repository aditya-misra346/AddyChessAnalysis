import { describe, it, expect } from "vitest";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-expect-error ESM script without .d.ts
import { splitBufferToChunks, verifyNnueHash } from "../scripts/fetch-nnue.mjs";
import nextConfig from "../next.config";

describe("fetch-nnue", () => {
  it("splits buffer into 4 chunks and produces verifiable manifest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "nnue-test-"));
    const sample = new Uint8Array(1025).map((_, i) => i % 251);
    const manifest = await splitBufferToChunks(sample, 4, dir, "nn-test.nnue");
    expect(manifest.chunkCount).toBe(4);
    expect(manifest.totalBytes).toBe(1025);
    expect(manifest.chunks).toHaveLength(4);
    const reassembled = Buffer.concat(
      manifest.chunks.map((c: { name: string }) => readFileSync(join(dir, c.name)))
    );
    expect(reassembled.equals(Buffer.from(sample))).toBe(true);
  });

  it("throws on SHA-256 prefix mismatch", () => {
    expect(() => verifyNnueHash(new Uint8Array([1, 2, 3]), "1a298aa575a0")).toThrow(/SHA-256/);
  });
});

describe("COOP/COEP headers", () => {
  it("configures same-origin COOP and require-corp COEP globally", async () => {
    const rules = await nextConfig.headers!();
    const globalRule = rules.find((r) => r.source === "/(.*)");
    expect(globalRule?.headers).toContainEqual({
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin",
    });
    expect(globalRule?.headers).toContainEqual({
      key: "Cross-Origin-Embedder-Policy",
      value: "require-corp",
    });
    const engineRule = rules.find((r) => r.source === "/engine/:path*");
    expect(engineRule?.headers).toContainEqual({
      key: "Cross-Origin-Resource-Policy",
      value: "same-origin",
    });
  });
});
