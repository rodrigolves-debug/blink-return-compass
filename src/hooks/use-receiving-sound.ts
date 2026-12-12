import { useEffect, useRef, useState } from "react";
import { SIGNALS, type ScanSignal } from "@/lib/scan-signal";

export type SoundStatus = "on" | "off" | "blocked" | "unsupported";

/** Som da bipagem. `status` só é "on" quando o navegador liberou o áudio de verdade. */
export function useReceivingSound() {
  const audio = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(true);
  async function activate() {
    try {
      if (!audio.current) {
        const Ctx = globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) { setSupported(false); return; }
        const ctx = new Ctx();
        ctx.onstatechange = () => setReady(ctx.state === "running");
        audio.current = ctx;
      }
      if (audio.current.state !== "running") await audio.current.resume();
      setReady(audio.current.state === "running");
    } catch { setReady(false); }
  }
  function play(signal: ScanSignal) {
    const ctx = audio.current;
    if (!enabled || !ctx || ctx.state !== "running") return;
    const { wave, tones } = SIGNALS[signal];
    for (const tone of tones) {
      const start = ctx.currentTime + tone.at;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = tone.freq;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.6, start + 0.01);
      gain.gain.setValueAtTime(0.6, start + tone.dur - 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + tone.dur);
      oscillator.connect(gain); gain.connect(ctx.destination);
      oscillator.start(start); oscillator.stop(start + tone.dur + 0.02);
    }
  }
  useEffect(() => () => { void audio.current?.close(); }, []);
  const status: SoundStatus = !supported ? "unsupported" : !enabled ? "off" : ready ? "on" : "blocked";
  return { enabled, ready, status, activate, play, toggle: () => { if (!enabled || ready) setEnabled((v) => !v); void activate(); } };
}
