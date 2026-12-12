import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), in: vi.fn(), order: vi.fn(), range: vi.fn(), rpc: vi.fn(), insert: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));
import { searchBatch } from "./batch.data";

describe("consulta em lote do Histórico", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of ["from", "select", "in", "order"] as const) mocks[key].mockReturnValue(mocks);
    mocks.range.mockResolvedValue({ data: [], error: null });
    mocks.rpc.mockResolvedValue({ data: [], error: null });
  });
  it("consulta em blocos, sem um pedido por código, e nunca grava", async () => {
    const codes = Array.from({ length: 400 }, (_, i) => `AWB${i}TX`);
    const r = await searchBatch(codes);
    expect(mocks.from.mock.calls.filter(([t]) => t === "packages")).toHaveLength(3);
    expect(mocks.from.mock.calls.filter(([t]) => t === "receiving_scans")).toHaveLength(3);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(mocks.rpc.mock.calls[0]?.[0]).toBe("caf_awb_details");
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(r.summary).toEqual({ searched: 400, found: 0, missing: 400, records: 0, outside: 0 });
  });
  it("propaga erro de leitura em vez de mostrar resultado parcial", async () => {
    mocks.range.mockResolvedValue({ data: null, error: new Error("falha") });
    await expect(searchBatch(["A1"])).rejects.toThrow("falha");
  });
});
