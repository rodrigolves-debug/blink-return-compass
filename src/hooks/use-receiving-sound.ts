import { useEffect, useRef, useState } from "react";

export function useReceivingSound() {
  const audio = useRef<AudioContext | null>(null);
  const [enabled, setEnabled] = useState(true);
  const [ready, setReady] = useState(false);
  async function activate() {
    try {
      if (!audio.current) audio.current = new AudioContext();
      if (audio.current.state === "suspended") await audio.current.resume();
      setReady(audio.current.state === "running");
    } catch { setReady(false); }
  }
  function play(success: boolean) {
    const ctx = audio.current;
    if (!enabled || !ctx || ctx.state !== "running") return;
    for (let i = 0; i < (success ? 1 : 2); i++) {
      const start = ctx.currentTime + i * 0.26;
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.frequency.value = success ? 880 : 220;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.55, start + 0.01);
      gain.gain.setValueAtTime(0.55, start + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.20);
      oscillator.connect(gain); gain.connect(ctx.destination);
      oscillator.start(start); oscillator.stop(start + 0.22);
    }
  }
  useEffect(() => () => { void audio.current?.close(); }, []);
  return { enabled, ready, activate, play, toggle: () => { if (!enabled || ready) setEnabled((v) => !v); void activate(); } };
}