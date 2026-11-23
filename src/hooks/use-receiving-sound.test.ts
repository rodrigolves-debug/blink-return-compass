import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReceivingSound } from "./use-receiving-sound";

describe("som de recebimento", () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it("ativar som por clique não o desliga; sucesso tem um tom e erro dois tons baixos", async () => {
    const frequencies: number[] = [];
    const start = vi.fn();
    const stop = vi.fn();
    const ramp = vi.fn();
    class Audio {
      state = "suspended";
      currentTime = 0;
      destination = {};
      async resume() { this.state = "running"; }
      async close() { this.state = "closed"; }
      createOscillator() {
        return { frequency: { set value(n: number) { frequencies.push(n); } }, connect: vi.fn(), start, stop };
      }
      createGain() { return { gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: ramp }, connect: vi.fn() }; }
    }
    vi.stubGlobal("AudioContext", Audio);
    const { result, unmount } = renderHook(() => useReceivingSound());
    act(() => result.current.play(true));
    expect(start).not.toHaveBeenCalled();
    await act(async () => { result.current.toggle(); });
    expect(result.current.enabled).toBe(true);
    expect(result.current.ready).toBe(true);
    act(() => result.current.play(true));
    expect(frequencies).toEqual([880]);
    expect(ramp).toHaveBeenCalledWith(0.55, 0.01);
    expect(stop).toHaveBeenCalledWith(0.22);
    act(() => result.current.play(false));
    expect(frequencies).toEqual([880, 220, 220]);
    expect(start).toHaveBeenCalledTimes(3);
    await act(async () => { result.current.toggle(); });
    act(() => result.current.play(true));
    expect(start).toHaveBeenCalledTimes(3);
    unmount();
  });
});