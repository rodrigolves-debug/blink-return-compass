import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ invalidateQueries: vi.fn(), channel: vi.fn(), removeChannel: vi.fn() }));
vi.mock("@tanstack/react-query", () => {
  const client = { invalidateQueries: mocks.invalidateQueries };
  return { useQueryClient: () => client };
});
vi.mock("@/integrations/supabase/client", () => ({ supabase: { channel: mocks.channel, removeChannel: mocks.removeChannel } }));
import { useReceivingLive } from "./use-receiving-live";

describe("recebimentos ao vivo", () => {
  let callback: ((event: { new: Record<string, unknown> }) => void) | undefined;
  let archiveCallback: (() => void) | undefined;
  let status: ((state: string) => void) | undefined;
  const channel = { on: vi.fn(), subscribe: vi.fn() };
  beforeEach(() => {
    vi.clearAllMocks(); vi.useFakeTimers(); callback = undefined; archiveCallback = undefined; status = undefined;
    mocks.channel.mockReturnValue(channel);
    mocks.removeChannel.mockResolvedValue("ok");
    channel.on.mockImplementation((_type, filter, cb) => {
      if (filter.event === "INSERT") callback = cb;
      if (filter.event === "UPDATE") archiveCallback = cb;
      return channel;
    });
    channel.subscribe.mockImplementation((cb) => { status = cb; return channel; });
  });
  afterEach(() => { vi.useRealTimers(); });
  it("nova bipagem invalida somente recebimentos, destaca linha e limpa assinatura", () => {
    // Stable query client matches the real provider and prevents render resubscriptions.
    const { result, unmount } = renderHook(() => useReceivingLive());
    if (!callback || !status) throw new Error("assinatura ausente");
    act(() => { status?.("SUBSCRIBED"); });
    expect(result.current.live).toBe(true);
    mocks.invalidateQueries.mockClear();
    act(() => { callback?.({ new: { id: "remote", scanner_id: "outro-dispositivo" } }); });
    expect(result.current.recent.has("remote")).toBe(true);
    act(() => { vi.advanceTimersByTime(250); });
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ["receiving"] });
    expect(mocks.invalidateQueries.mock.calls.every(([f]) => f.queryKey[0] === "receiving")).toBe(true);
    act(() => { vi.advanceTimersByTime(7000); });
    expect(result.current.recent.has("remote")).toBe(false);
    unmount();
    expect(mocks.removeChannel).toHaveBeenCalledWith(channel);
  });
  it("arquivamento atualiza feed e relatório abertos, sem realçar nova bipagem nem invalidar devoluções", () => {
    const { result, unmount } = renderHook(() => useReceivingLive());
    if (!archiveCallback) throw new Error("assinatura de arquivamento ausente");
    act(() => { archiveCallback?.(); archiveCallback?.(); });
    expect(result.current.recent.size).toBe(0);
    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(250); });
    expect(mocks.invalidateQueries.mock.calls).toEqual([[{ queryKey: ["receiving"] }]]);
    unmount();
  });
});