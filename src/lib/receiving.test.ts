import { describe, expect, it } from "vitest";
import { normalizeCode } from "./returns";
import { bahiaDay, bahiaTime, citiesFor, filterReceiving, receivingBounds, receivingSheets, receivingSummary, validateReceiving, type ReceivingFilters, type ReceivingScan } from "./receiving";

const row = (patch: Partial<ReceivingScan> = {}): ReceivingScan => ({ id: "1", carrier: "shopee", city: "Antas", code: "BR001", scanned_at: "2026-11-23T03:00:01.000Z", scanned_by: "user", scanned_by_email: "analista@example.test", scanner_id: "device", ...patch });
const filters: ReceivingFilters = { carrier: "all", city: "all", period: "today", day: "2026-11-23" };
describe("Recebimento independente", () => {
  it.each(["shopee", "imile"] as const)("%s permite exatamente as sete cidades informadas", (carrier) => {
    expect(citiesFor(carrier)).toEqual(["Antas", "Canudos", "Sítio", "Novo Triunfo", "Pedro Alexandre", "Coronel", "Jeremoabo"]);
    expect(validateReceiving(carrier, "Uauá", carrier === "shopee" ? "BR001" : "000123")).not.toBeNull();
  });
  it("Total Express permite as sete cidades e Uauá, sem renomear Coronel e Sítio", () => {
    expect(citiesFor("total_express")).toEqual(["Antas", "Canudos", "Sítio", "Novo Triunfo", "Pedro Alexandre", "Coronel", "Jeremoabo", "Uauá"]);
    expect(validateReceiving("total_express", "Uauá", "000123")).toBeNull();
    expect(validateReceiving("total_express", "Sitio", "000123")).not.toBeNull();
    expect(validateReceiving("total_express", "Coronel João Sá", "000123")).not.toBeNull();
  });
  it("normaliza em maiúsculas sem espaços e preserva zeros", () => {
    expect(normalizeCode(" b r 000123 \n")).toBe("BR000123");
    expect(normalizeCode(" 000123 ")).toBe("000123");
    expect(validateReceiving("shopee", "Antas", "awb123")).not.toBeNull();
    expect(validateReceiving("imile", "Antas", "000123")).toBeNull();
    expect(validateReceiving("shopee", "", "BR123")).not.toBeNull();
  });
  it("corta dias às 03:00 UTC e apresenta horário America/Bahia", () => {
    expect(bahiaDay("2026-11-23T02:59:59.000Z")).toBe("2026-11-22");
    expect(bahiaDay("2026-11-23T03:00:00.000Z")).toBe("2026-11-23");
    expect(bahiaTime("2026-11-23T03:00:01.000Z")).toBe("00:00:01");
    expect(receivingBounds(filters)).toEqual({ start: "2026-11-23T03:00:00.000Z", end: "2026-11-24T03:00:00.000Z" });
    expect(filterReceiving([row({ scanned_at: "2026-11-23T03:00:00+00:00" })], filters)).toHaveLength(1);
  });
  it("sete dias inclui hoje e seis anteriores; mês e total têm cortes locais", () => {
    expect(receivingBounds({ ...filters, period: "7" }).start).toBe("2026-11-17T03:00:00.000Z");
    expect(receivingBounds({ ...filters, period: "month" }).start).toBe("2026-11-01T03:00:00.000Z");
    expect(receivingBounds({ ...filters, period: "all" }).start).toBeNull();
  });
  it("filtra cidade, transportadora e período sem usar datas de packages", () => {
    const rows = [row(), row({ id: "2", city: "Jeremoabo" }), row({ id: "3", carrier: "imile" }), row({ id: "4", scanned_at: "2026-11-23T02:59:59.000Z" }), row({ id: "5", scanned_at: "2026-11-24T03:00:00.000Z" })];
    expect(filterReceiving(rows, { ...filters, city: "Antas", carrier: "shopee" }).map((r) => r.id)).toEqual(["1"]);
    expect(filterReceiving(rows, filters)).toHaveLength(3);
  });
  it("agrupa dia, mês e ano exclusivamente pelo horário da bipagem em Bahia", () => {
    const rows = [row({ scanned_at: "2027-01-01T02:59:59.000Z" }), row({ id: "2", scanned_at: "2027-01-01T03:00:00.000Z" }), row({ id: "3", scanned_at: "2027-01-01T04:00:00.000Z" })];
    expect(receivingSummary(rows, "day").timeline).toEqual([{ period: "2026-12-31", count: 1 }, { period: "2027-01-01", count: 2 }]);
    expect(receivingSummary(rows, "month").timeline).toEqual([{ period: "2026-12", count: 1 }, { period: "2027-01", count: 2 }]);
    expect(receivingSummary(rows, "year").timeline).toEqual([{ period: "2026", count: 1 }, { period: "2027", count: 2 }]);
  });
  it("exporta resumo por cidade e todos os códigos como texto com horário e responsável", () => {
    const rows = [row({ carrier: "imile", code: "000123" }), row({ id: "2", carrier: "imile", code: "000124" }), row({ id: "3", city: "Canudos" })];
    const sheets = receivingSheets(rows);
    expect(sheets[0]?.name).toBe("Resumo por cidade");
    expect(sheets[0]?.rows).toContainEqual({ Transportadora: "iMile", Cidade: "Antas", "Quantidade de pacotes": 2, "Fora da viagem": 0 });
    expect(sheets.map((s) => s.name)).toEqual(["Resumo por cidade", "Antas", "Canudos", "Volume por período", "Critérios"]);
    expect(sheets[1]?.rows).toHaveLength(2);
    expect(sheets[2]?.rows).toHaveLength(1);
    expect(sheets[2]?.rows[0]).toMatchObject({ No: 1, Cidade: "Canudos" });
    expect(sheets[1]?.rows[0]).toEqual({ No: 1, Transportadora: "iMile", Cidade: "Antas", "Código BR/AWB/Código": "000123", "Data e horário da bipagem": "23/11/2026, 00:00:01", "Bipado por": "analista@example.test", "Está na viagem?": "Sem romaneio", Sinalização: "" });
  });
  it("estado vazio não inventa volumes", () => {
    expect(receivingSummary([], "day")).toEqual({ total: 0, timeline: [], cities: [] });
  });
  it("testes arquivados ficam fora dos filtros, totais e exportações operacionais", () => {
    const rows = [row(), row({ id: "2", code: "BR002", archived_at: "2026-11-23T12:48:00Z" })];
    expect(filterReceiving(rows, filters).map((r) => r.id)).toEqual(["1"]);
    expect(receivingSummary(rows, "day").total).toBe(1);
    expect(receivingSheets(rows)[1]?.rows).toHaveLength(1);
  });
  it("exporta Está na viagem? com SIM/NÃO, destaca os NÃO e lista os fora da viagem em aba própria", () => {
    const rows = [row({ carrier: "total_express", code: "AMZ1TX", in_trip: true }), row({ id: "2", carrier: "total_express", code: "AMZ2TX", in_trip: false }), row({ id: "3", code: "BR9", in_trip: null })];
    const sheets = receivingSheets(rows);
    expect(sheets.map((s) => s.name)).toEqual(["Resumo por cidade", "Antas", "Fora da viagem", "Volume por período", "Critérios"]);
    expect((sheets[1]?.rows as Record<string, unknown>[]).map((r) => [r["Código BR/AWB/Código"], r["Está na viagem?"], r["Sinalização"]])).toEqual([["AMZ1TX", "SIM", ""], ["AMZ2TX", "NÃO", "FORA DA VIAGEM"], ["BR9", "Sem romaneio", ""]]);
    expect(sheets[2]?.rows).toEqual([expect.objectContaining({ "Código BR/AWB/Código": "AMZ2TX", "Está na viagem?": "NÃO", Sinalização: "FORA DA VIAGEM" })]);
    expect(sheets[0]?.rows).toContainEqual({ Transportadora: "Total Express", Cidade: "Antas", "Quantidade de pacotes": 2, "Fora da viagem": 1 });
  });
});
