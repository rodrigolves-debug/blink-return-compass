import { describe, expect, it } from "vitest";
import { checkSheet, journeyType, linesFromGrid, sheetRows, type PackageRow } from "./returns";

const base: Omit<PackageRow, "id" | "code" | "category"> = {
  carrier: "shopee", stage: "na_base", district: null, weight_kg: null, notes: null, created_at: "2026-01-01T10:00:00Z",
  created_by_email: null, received_at: null, sent_at: null, sent_by_email: null, shipment_id: null, batch_id: null,
};
const pkg = (id: string, code: string, category: PackageRow["category"], extra: Partial<PackageRow> = {}): PackageRow =>
  ({ ...base, id, code, category, ...extra });

describe("folha do SOC", () => {
  it("devolução vira Return", () => expect(journeyType("devolucao")).toBe("Return"));
  it("PUDO vira Forward", () => expect(journeyType("pudo")).toBe("Forward"));
  it("duplicado vira DUPLICADA", () => expect(journeyType("duplicado")).toBe("DUPLICADA"));
  it("avaria vira AVARIAS", () => expect(journeyType("avaria")).toBe("AVARIAS"));
  it("os quatro tipos entram, na ordem Forward, Return, DUPLICADA, AVARIAS", () => {
    const rows = sheetRows([pkg("a", "BR4", "avaria"), pkg("b", "BR3", "duplicado"), pkg("c", "BR2", "devolucao"), pkg("d", "BR1", "pudo")]);
    expect(rows.map((r) => r["Journey Type"])).toEqual(["Forward", "Return", "DUPLICADA", "AVARIAS"]);
  });
});

describe("conferência da folha", () => {
  const grid = [["No", "Tracking Number", "Journey Type"], [1, "BR1", "Return"], [2, "BR2", "Return"], [3, "BR9", "Return"], [4, "BR1", "Return"], [5, "BR3", "Forward"]];
  const pkgs = [
    pkg("1", "BR1", "devolucao", { stage: "enviado_soc" }),
    pkg("2", "BR2", "devolucao"),
    pkg("3", "BR3", "devolucao"),
  ];
  const { lines } = linesFromGrid(grid);
  const out = checkSheet(lines, pkgs, "shopee");
  it("nenhuma linha é descartada", () => expect(out).toHaveLength(5));
  it("já enviado", () => expect(out[0]!.result).toBe("enviado"));
  it("ainda na base", () => expect(out[1]!.result).toBe("na_base"));
  it("não encontrado", () => expect(out[2]!.result).toBe("nao_encontrado"));
  it("código repetido é divergência", () => expect(out[3]!.result).toBe("divergencia"));
  it("Journey Type diferente é divergência", () => expect(out[4]!.result).toBe("divergencia"));
  it("registro legado é divergência", () => {
    const r = checkSheet(lines.slice(0, 1), [pkg("1", "BR1", "devolucao", { stage: "conferencia_legado" })], "shopee");
    expect(r[0]!.result).toBe("divergencia");
  });
  it("outra transportadora é divergência", () => {
    const r = checkSheet(lines.slice(1, 2), [pkg("2", "BR2", "devolucao", { carrier: "imile" })], "shopee");
    expect(r[0]!.result).toBe("divergencia");
  });
});
