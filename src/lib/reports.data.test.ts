import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), is: vi.fn(), order: vi.fn(), range: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { fetchReportPackages } from "./reports.data";

describe("consulta paginada de Relatórios", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockReturnValue(mocks); mocks.select.mockReturnValue(mocks); mocks.is.mockReturnValue(mocks); mocks.order.mockReturnValue(mocks);
  });
  it("lê mais de 1000 ativos sem duplicar linhas com ordenação por ID único", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })), error: null });
    mocks.range.mockResolvedValueOnce({ data: [{ id: "999" }, { id: "1000" }], error: null });
    expect(await fetchReportPackages()).toHaveLength(1001);
    expect(mocks.range.mock.calls).toEqual([[0, 999], [1000, 1999]]);
    expect(mocks.is).toHaveBeenCalledWith("archived_at", null);
    expect(mocks.order).toHaveBeenCalledWith("id");
  });
  it("informa erro em vez de apresentar totais parciais", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ id: String(i) })), error: null });
    mocks.range.mockResolvedValueOnce({ data: null, error: new Error("indisponível") });
    await expect(fetchReportPackages()).rejects.toThrow("indisponível");
  });
});