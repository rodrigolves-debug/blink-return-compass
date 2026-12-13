import { describe, expect, it } from "vitest";
import { matchSheetCodes, sheetSelection } from "./sheet-selection";

const rows = [
  { id: "a", code: "BR123", carrier: "shopee", stage: "na_base" },
  { id: "b", code: "BR456", carrier: "shopee", stage: "enviado_soc" },
  { id: "c", code: "AWB789", carrier: "total_express", stage: "na_base" },
  { id: "d", code: "AWB999", carrier: "total_express", stage: "devolvido_transportadora" },
] as const;

describe("seleção para folha", () => {
  it("normaliza lote e deduplica na ordem, selecionando só disponíveis da transportadora", () => {
    const result = matchSheetCodes(" br123;BR456\nBR123, AWB789 inexistente", [...rows], "shopee");
    expect(result.ids).toEqual(["a"]);
    expect(result.unavailable).toEqual(["BR456", "AWB789", "INEXISTENTE"]);
    expect(result.duplicates).toBe(1);
  });
  it("bip individual encontra AWB na base, mas não pacote já devolvido", () => {
    expect(matchSheetCodes("awb789", [...rows], "total_express").ids).toEqual(["c"]);
    expect(matchSheetCodes("AWB999", [...rows], "total_express").ids).toEqual([]);
  });
  it("seleção vazia explícita nunca inclui todos e seleção acumulada não repete pacotes", () => {
    expect(sheetSelection([...rows], new Set(), true)).toEqual([]);
    expect(sheetSelection([...rows], new Set(["a", "a", "b"]), true).map((r) => r.id)).toEqual(["a"]);
    expect(sheetSelection([...rows], new Set(), false).map((r) => r.id)).toEqual(["a", "c"]);
  });
});