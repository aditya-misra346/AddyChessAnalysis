/**
 * Dedicated ES Module Web Worker running Stockfish 19 WASM (Relaxed-SIMD / SIMD128 + pthreads).
 */
let sfModule = null;
let ready = false;
let waitingReady = false;

function sendCmd(cmd) {
  if (!sfModule) return;
  sfModule.ccall("sf_command", null, ["string"], [cmd]);
}

self.onmessage = async (event) => {
  const msg = event.data;
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "init") {
    try {
      const variant = msg.variant === "relaxed" ? "relaxed" : "simd";
      const modUrl = `/engine/bin/stockfish19-${variant}.js`;
      const imported = await import(modUrl);
      const createModule = imported.default;

      sfModule = await createModule({
        locateFile: (path) => `/engine/bin/${path}`,
        print: (line) => {
          const text = String(line);
          if (waitingReady && text === "readyok") {
            waitingReady = false;
            ready = true;
            self.postMessage({ type: "ready", variant });
          }
          self.postMessage({ type: "uci", line: text });
        },
        printErr: (line) => {
          self.postMessage({ type: "stderr", line: String(line) });
        },
      });

      const nnueBytes = new Uint8Array(msg.nnueBuffer);
      sfModule.FS.writeFile("/nn-1a298aa575a0.nnue", nnueBytes);

      sfModule.ccall("sf_init", null, [], []);
      waitingReady = true;
      sendCmd("uci");
      sendCmd("setoption name EvalFile value /nn-1a298aa575a0.nnue");
      sendCmd("setoption name UCI_ShowWDL value true");
      if (msg.threads) sendCmd(`setoption name Threads value ${msg.threads}`);
      if (msg.hashMb) sendCmd(`setoption name Hash value ${msg.hashMb}`);
      if (msg.multiPV) sendCmd(`setoption name MultiPV value ${msg.multiPV}`);
      sendCmd("isready");
    } catch (err) {
      self.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
    return;
  }

  if (msg.type === "cmd" && ready) {
    try {
      sendCmd(msg.cmd);
    } catch (err) {
      self.postMessage({
        type: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }
};
