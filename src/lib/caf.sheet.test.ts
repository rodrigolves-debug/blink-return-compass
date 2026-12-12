import { describe, expect, it } from "vitest";
import { parseCafRows } from "./caf";
describe("parseCafRows", () => {
  it("lê AWBs por CAF e cidade sem IA", () => {
    const s = parseCafRows("v.xlsx", [["Viagem"], ["AWB", "CAF", "Cidade", "Destinatário", "CEP", "Cor"], ["tx123", "55", "jeremoabo", "Ana", "48540000", "azul"], ["TX124", "55", "Jeremoabo", "Bia", "", ""], ["TX9", "56", "Uaua", "Caio", "", ""]]);
    expect(s).toHaveLength(2);
    expect(s[0]!.city).toBe("Jeremoabo");
    expect(s[0]!.items.map((i) => i.awb)).toEqual(["TX123", "TX124"]);
    expect(s[0]!.items[0]!.extra).toEqual([{ field: "Cor", value: "azul" }]);
    expect(s[1]!.city).toBe("Uauá");
  });
  it("rejeita planilha sem coluna AWB", () => { expect(() => parseCafRows("x.csv", [["CEP"], ["1"]])).toThrow(/AWB/); });
});

describe("vínculo CAF ↔ AWB", () => {
  it("preenche colunas da CAF e o recebimento real da base", async () => {
    const { cafColumnsFor } = await import("./caf");
    const links = new Map([["INTT1TX", { awb: "INTT1TX", caf: "245", city: "Antas", recipient: "Ana", address: "Rua A, 1", weight: "1,2", description: "", extra: [{ field: "Produto", value: "Celular" }], trip: "T1", received_at: "2026-12-01T13:00:00Z" }]]);
    const c = cafColumnsFor("intt1tx", links, null, "2026-12-02T10:00:00Z");
    expect(c).toMatchObject({ CAF: "245", "Produto/Descrição": "Celular", Peso: "1,2", Destinatário: "Ana", "Endereço completo": "Rua A, 1", Cidade: "Antas" });
    expect(c["Recebido em"]).toContain("01/12/2026");
  });
  it("marca Sem dados CAF sem inventar", async () => {
    const { cafColumnsFor, NO_CAF } = await import("./caf");
    const c = cafColumnsFor("INTT9TX", new Map(), null, null);
    expect(c.CAF).toBe(NO_CAF); expect(c.Destinatário).toBe(""); expect(c["Dados CAF"]).toBe(NO_CAF);
  });
  it("folha Total inclui as colunas CAF com as operacionais", async () => {
    const { totalSheetRows } = await import("./returns");
    const rows = totalSheetRows([{ code: "A1", caf: null, notes: "obs", created_at: "2026-01-01", in_trip: false }], () => ({ CAF: "9", Cidade: "Uauá" }));
    expect(rows[0]).toEqual({ AWB: "A1", CAF: "9", Cidade: "Uauá", "OBSERVAÇÃO": "obs", "Está na viagem?": "NÃO", Sinalização: "FORA DA VIAGEM" });
  });
});
