import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReceivingScan } from "./receiving";
const mocks = vi.hoisted(() => ({ from: vi.fn(), select: vi.fn(), is: vi.fn(), lt: vi.fn(), gte: vi.fn(), eq: vi.fn(), order: vi.fn(), range: vi.fn(), insert: vi.fn(), single: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: mocks.from } }));
import { fetchReceiving, persistReceiving, submitReceiving, type ScanInput } from "./receiving.data";
const input: ScanInput = { carrier: "shopee", city: "Antas", code: " br 001 ", scanner_id: "device", scanned_by: "user", scanned_by_email: "analista@example.test" };
const row: ReceivingScan = { ...input, code: "BR001", id: "1", scanned_at: "2026-11-23T03:00:01.000Z" };
describe("persistência e consultas de Recebimento", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of ["from", "select", "is", "lt", "gte", "eq", "order", "insert"] as const) mocks[key].mockReturnValue(mocks);
  });
  it("grava somente receiving_scans com identidade e sem enviar timestamp do navegador", async () => {
    mocks.single.mockResolvedValueOnce({ data: row, error: null });
    expect(await persistReceiving(input)).toEqual({ duplicate: false, row });
    expect(mocks.from.mock.calls).toEqual([["receiving_scans"]]);
    expect(mocks.insert).toHaveBeenCalledWith({ ...input, code: "BR001" });
  });
  it("trata corrida/duplicidade pelo índice único e retorna cidade/horário anterior", async () => {
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: "23505" } }).mockResolvedValueOnce({ data: row, error: null });
    expect(await persistReceiving(input)).toEqual({ duplicate: true, row });
    expect(mocks.insert).toHaveBeenCalledTimes(1);
    expect(mocks.eq.mock.calls).toEqual([["carrier", "shopee"], ["code", "BR001"]]);
  });
  it("cidade inválida não chega à gravação", async () => {
    await expect(persistReceiving({ ...input, city: "Uauá" })).rejects.toThrow();
    expect(mocks.insert).not.toHaveBeenCalled();
  });
  it("feed lê últimos 200; exportação percorre mais de 1000 sem duplicar", async () => {
    const f = { carrier: "shopee" as const, city: "Antas", period: "today", day: "2026-11-23" };
    mocks.range.mockResolvedValueOnce({ data: [row], count: 1200, error: null });
    expect((await fetchReceiving(f)).total).toBe(1200);
    expect(mocks.range).toHaveBeenLastCalledWith(0, 199);
    expect(mocks.is).toHaveBeenCalledWith("archived_at", null);
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, (_, i) => ({ ...row, id: String(i) })), count: 1001, error: null }).mockResolvedValueOnce({ data: [{ ...row, id: "999" }, { ...row, id: "1000" }], count: 1001, error: null });
    expect((await fetchReceiving(f, true)).rows).toHaveLength(1001);
    expect(mocks.range.mock.calls.slice(-2)).toEqual([[0, 999], [1000, 1999]]);
    expect(mocks.gte).toHaveBeenCalledWith("scanned_at", "2026-11-23T03:00:00.000Z");
    expect(mocks.lt).toHaveBeenCalledWith("scanned_at", "2026-11-24T03:00:00.000Z");
  });
  it("consulta de duplicidade ignora os testes arquivados", async () => {
    mocks.single.mockResolvedValueOnce({ data: null, error: { code: "23505" } }).mockResolvedValueOnce({ data: row, error: null });
    await persistReceiving(input);
    expect(mocks.is.mock.calls).toEqual([["archived_at", null]]);
  });
  it("falha de página não retorna exportação incompleta", async () => {
    mocks.range.mockResolvedValueOnce({ data: Array.from({ length: 1000 }, () => row), count: 1200, error: null }).mockResolvedValueOnce({ error: new Error("rede"), data: null });
    await expect(fetchReceiving({ carrier: "all", city: "all", period: "all", day: "2026-11-23" }, true)).rejects.toThrow("rede");
  });
  it("fixa corte de exportação para que novas leituras não desloquem páginas", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-23T12:00:00.000Z"));
    try {
      mocks.range.mockImplementationOnce(async () => {
        vi.setSystemTime(new Date("2026-11-23T12:01:00.000Z"));
        return { data: Array.from({ length: 1000 }, (_, i) => ({ ...row, id: String(i) })), count: 1001, error: null };
      }).mockResolvedValueOnce({ data: [{ ...row, id: "1000" }], count: 1001, error: null });
      await fetchReceiving({ carrier: "all", city: "all", period: "today", day: "2026-11-23" }, true);
      expect(mocks.lt.mock.calls).toEqual([["scanned_at", "2026-11-23T12:00:00.000Z"], ["scanned_at", "2026-11-23T12:00:00.000Z"]]);
    } finally { vi.useRealTimers(); }
  });
  it("não emite beep antes do banco confirmar; sucesso toca uma única vez", async () => {
    let resolve: ((result: { duplicate: boolean; row: ReceivingScan }) => void) | undefined;
    const persist = vi.fn(() => new Promise<{ duplicate: boolean; row: ReceivingScan }>((r) => { resolve = r; }));
    const beep = vi.fn();
    const pending = submitReceiving(input, beep, persist);
    expect(beep).not.toHaveBeenCalled();
    if (!resolve) throw new Error("resolução ausente");
    resolve({ duplicate: false, row });
    await pending;
    expect(beep.mock.calls).toEqual([["ok"]]);
  });
  it("duplicado toca erro, nunca sucesso", async () => {
    const beep = vi.fn();
    await submitReceiving(input, beep, async () => ({ duplicate: true, row }));
    expect(beep.mock.calls).toEqual([["duplicate"]]);
  });
  it("falha toca erro uma vez e preserva a leitura para nova tentativa", async () => {
    const beep = vi.fn();
    await expect(submitReceiving(input, beep, async () => { throw new Error("rede"); })).rejects.toThrow("rede");
    expect(beep.mock.calls).toEqual([["error"]]);
    expect(input.code).toBe(" br 001 ");
  });
});