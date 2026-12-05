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
