import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReceivingSound } from "./use-receiving-sound";
import { SIGNALS, cafSignal, tripColumns, type ScanSignal } from "@/lib/scan-signal";

describe("som de recebimento", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("só informa som ligado depois que o navegador libera o áudio, e cada evento toca o próprio padrão", async () => {
    const played: { type: string; freq: number }[] = [];
    const start = vi.fn();
    class Audio {
      state = "suspended";
      currentTime = 0;
      destination = {};
      onstatechange: (() => void) | null = null;
      async resume() { this.state = "running"; }
      async close() { this.state = "closed"; }
      createOscillator() {
        const osc = { type: "sine", frequency: { set value(n: number) { played.push({ type: osc.type, freq: n }); } }, connect: vi.fn(), start, stop: vi.fn() };
        return osc;
      }
      createGain() { return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() }; }
    }
    vi.stubGlobal("AudioContext", Audio);
    const { result, unmount } = renderHook(() => useReceivingSound());
    expect(result.current.status).toBe("blocked");
    act(() => result.current.play("ok"));
    expect(start).not.toHaveBeenCalled();
    await act(async () => { await result.current.activate(); });
    expect(result.current.status).toBe("on");
    for (const signal of ["ok", "outside", "duplicate", "error"] as ScanSignal[]) {
      played.length = 0;
      act(() => result.current.play(signal));
      expect(played).toEqual(SIGNALS[signal].tones.map((t) => ({ type: SIGNALS[signal].wave, freq: t.freq })));
    }
    const before = start.mock.calls.length;
    await act(async () => { result.current.toggle(); });
    expect(result.current.status).toBe("off");
    act(() => result.current.play("ok"));
    expect(start).toHaveBeenCalledTimes(before);
    unmount();
  });
  it("sem suporte a áudio, informa indisponível em vez de ligado", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const { result } = renderHook(() => useReceivingSound());
    await act(async () => { await result.current.activate(); });
    expect(result.current.status).toBe("unsupported");
  });
});

describe("sinais de bipagem", () => {
  it("normal, fora da viagem, duplicado e erro têm sons diferentes entre si", () => {
    const patterns = Object.values(SIGNALS).map((s) => `${s.wave}:${s.tones.map((t) => `${t.freq}@${t.at}`).join(",")}`);
    expect(new Set(patterns).size).toBe(4);
    expect(new Set(Object.values(SIGNALS).map((s) => s.label)).size).toBe(4);
    expect(new Set(Object.values(SIGNALS).map((s) => s.tones.length)).size).toBe(4);
  });
  it("fora da viagem tem sinal próprio; cidade errada, viagem fechada e código inválido são erro", () => {
    expect(cafSignal("success")).toBe("ok");
    expect(cafSignal("outside")).toBe("outside");
    expect(cafSignal("duplicate")).toBe("duplicate");
    expect(["city", "closed", "invalid"].map((s) => cafSignal(s as "city"))).toEqual(["error", "error", "error"]);
  });
  it("planilha responde SIM, NÃO com destaque, ou Sem romaneio quando não há lista", () => {
    expect(tripColumns(true)).toEqual({ "Está na viagem?": "SIM", Sinalização: "" });
    expect(tripColumns(false)).toEqual({ "Está na viagem?": "NÃO", Sinalização: "FORA DA VIAGEM" });
    expect(tripColumns(null)).toEqual({ "Está na viagem?": "Sem romaneio", Sinalização: "" });
  });
});
