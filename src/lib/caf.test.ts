import { describe, expect, it } from "vitest";
import { cafFeedback, cafManifest, cafSheets, isCafAwb, validateCafSources, type CafSource } from "./caf";

const source = (): CafSource => ({ filename: "caf.jpg", caf: "24635586", city: "Novo Triunfo", page: 1, pages: 1, total: 1, header: [{ field: "Motorista", value: "Alisson" }], warnings: [], items: [{ awb: "AMZC190694232X", caf: "24635586", city: "Novo Triunfo", recipient: "Gislenaldi", address: "Rua da Mangueira, 220", weight: "21,45", shipper: "AMAZON RETAIL", type: "B2C", service: "EXP", route: "ECT-[INC]", invoice: "", postcode: "", observation: "", description: "", extra: [] }] });
describe("CAFs Total no recebimento", () => {
  it("AWB fora da viagem gera aviso sem sucesso", () => expect(cafFeedback("outside")).toEqual({ success: false, error: false, warning: true }));
  it("AWB duplicado gera erro e não sucesso", () => expect(cafFeedback("duplicate")).toEqual({ success: false, error: true, warning: false }));
  it("código incorreto gera erro", () => expect(cafFeedback("invalid").error).toBe(true));
  it("AWB confirmado gera sucesso", () => expect(cafFeedback("success")).toEqual({ success: true, error: false, warning: false }));
  it("rejeita CEP 4585000", () => expect(isCafAwb("4585000")).toBe(false));
  it("rejeita NF 93549783", () => expect(isCafAwb("93549783")).toBe(false));
  it("aceita AWB Total em maiúsculas normalizadas", () => expect(cafManifest([source()])[0]?.awb).toBe("AMZC190694232X"));
  it("impede AWB duplicado nas CAFs", () => { const s = source(); const first = s.items[0]; if (!first) throw Error("fixture"); s.items.push(first); s.total = 2; expect(validateCafSources([s])).toContain("AWB duplicado"); });
  it("impede iniciar Jeremoabo apenas com página 1 de 7", () => { const s = source(); s.city = "Jeremoabo"; s.pages = 7; expect(validateCafSources([s])).toContain("1 de 7"); });
  it("confere o total de AWBs do cabeçalho", () => { const s = source(); s.total = 9; expect(validateCafSources([s])).toContain("total do cabeçalho (9)"); });
  it("mantém cidades Total e aceita CAF completa revisada", () => expect(validateCafSources([source()])).toBeNull());
  it("exporta todos os dados CAF e horário Bahia sem confundir pendente com recebido", () => {
    const sheets = cafSheets("Viagem", [source()], [{ code: "AMZC190694232X", scanned_at: "2026-11-29T15:00:00Z", scanned_by_email: "operacao@example.com" }]);
    expect(sheets[0]?.rows[0]).toMatchObject({ CAF: "24635586", AWB: "AMZC190694232X", Destinatário: "Gislenaldi", Endereço: "Rua da Mangueira, 220", Peso: "21,45", Situação: "Recebido", "Bipado em": "29/11/2026, 12:00:00" });
    expect(cafSheets("Viagem", [source()], [])[0]?.rows[0]).toMatchObject({ Situação: "Pendente" });
  });
});