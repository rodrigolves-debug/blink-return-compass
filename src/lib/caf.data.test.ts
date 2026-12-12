import { describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: mocks.rpc } }));
import { scanCaf, submitCaf, type cafScanResultSchema } from "./caf.data";
import type { z } from "zod";
describe("Conferência CAF atômica", () => {
  it("envia viagem, AWB, cidade e dispositivo apenas à conferência independente", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: { status: "outside" }, error: null });
    expect(await scanCaf("trip", "AMZC190694232X", "Novo Triunfo", "scanner")).toEqual({ status: "outside" });
    expect(mocks.rpc).toHaveBeenCalledWith("scan_receiving_caf", { p_trip: "trip", p_code: "AMZC190694232X", p_city: "Novo Triunfo", p_scanner: "scanner" });
  });
  it("som de sucesso só depois de confirmar a gravação", async () => {
    let resolve: ((r: z.infer<typeof cafScanResultSchema>) => void) | undefined;
    const persist = () => new Promise<z.infer<typeof cafScanResultSchema>>((r) => { resolve = r; });
    const beep = vi.fn();
    const pending = submitCaf("trip", "AMZC190694232X", "Novo Triunfo", "scanner", beep, persist);
    expect(beep).not.toHaveBeenCalled();
    if (!resolve) throw Error("fixture"); resolve({ status: "success" }); await pending;
    expect(beep.mock.calls).toEqual([["ok"]]);
  });
  it("duplicidade retorna erro sonoro sem sucesso", async () => { const beep = vi.fn(); await submitCaf("trip", "AMZC190694232X", "Novo Triunfo", "scanner", beep, async () => ({ status: "duplicate" })); expect(beep.mock.calls).toEqual([["duplicate"]]); });
  it("AWB fora da viagem é registrada e toca o sinal próprio, não o de erro nem o de duplicado", async () => { const beep = vi.fn(); const r = await submitCaf("trip", "AMZC190694232X", "Novo Triunfo", "scanner", beep, async () => ({ status: "outside", scan: { id: "1", code: "AMZC190694232X", city: "Novo Triunfo", scanned_at: "2026-12-12T12:00:00Z", scanned_by_email: "a@blink", in_trip: false } })); expect(beep.mock.calls).toEqual([["outside"]]); expect(r.scan?.in_trip).toBe(false); });
  it("falha de persistência emite erro exatamente uma vez", async () => { const beep = vi.fn(); await expect(submitCaf("trip", "AMZC190694232X", "Novo Triunfo", "scanner", beep, async () => { throw Error("rede"); })).rejects.toThrow("rede"); expect(beep.mock.calls).toEqual([["error"]]); });
});