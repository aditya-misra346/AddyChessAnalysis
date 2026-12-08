/**
 * Zero-dependency Web Audio API chess sound effects (COEP-safe, no external audio files).
 */
export type SoundKind = "move" | "capture" | "check" | "castle" | "promote" | "end";

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function playChessSound(kind: SoundKind): void {
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const playTone = (
    freq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    type: OscillatorType = "triangle",
    offset = 0
  ) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now + offset);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + offset + duration);
    gain.gain.setValueAtTime(gainVal, now + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, now + offset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    osc.stop(now + offset + duration + 0.01);
  };

  switch (kind) {
    case "move":
      playTone(240, 120, 0.065, 0.16, "triangle");
      break;
    case "capture":
      playTone(340, 95, 0.09, 0.24, "sawtooth");
      playTone(180, 70, 0.08, 0.18, "triangle", 0.015);
      break;
    case "check":
      playTone(580, 440, 0.09, 0.2, "sine");
      playTone(760, 520, 0.11, 0.18, "triangle", 0.055);
      break;
    case "castle":
      playTone(230, 130, 0.06, 0.16, "triangle", 0);
      playTone(290, 150, 0.065, 0.16, "triangle", 0.075);
      break;
    case "promote":
      playTone(440, 660, 0.08, 0.18, "sine", 0);
      playTone(660, 880, 0.12, 0.2, "sine", 0.06);
      break;
    case "end":
      playTone(440, 330, 0.16, 0.18, "sine", 0);
      playTone(330, 260, 0.22, 0.16, "sine", 0.14);
      break;
  }
}
