import { describe, expect, it } from "vitest";
import { journeyType, sheetRows, validateCode, type PackageRow } from "./returns";

const base = { id: "1", carrier: "shopee", status: "pendente", district: null, weight_kg: null, notes: null, created_by_email: null, returned_at: null, returned_by_email: null, batch_id: null } as const;

describe("folha de devolução", () => {
  it("devolução vira Return", () => expect(journeyType("devolucao")).toBe("Return"));
  it("PUDO vira Forward", () => expect(journeyType("pudo")).toBe("Forward"));
  it("duplicado vira DUPLICADA", () => expect(journeyType("duplicado")).toBe("DUPLICADA"));
  it("avarias não entram na folha", () => {
    const rows = sheetRows([
      { ...base, id: "a", code: "BR1", category: "avaria", created_at: "2026-01-01T10:00:00Z" },
      { ...base, id: "b", code: "BR2", category: "devolucao", created_at: "2026-01-01T10:00:00Z" },
    ] as PackageRow[]);
    expect(rows.map((r) => r["Tracking Number"])).toEqual(["BR2"]);
  });
  it("código Shopee precisa começar com BR", () => {
    expect(validateCode("shopee", "XX123456")).not.toBeNull();
    expect(validateCode("shopee", "BR262880476196E")).toBeNull();
  });
});
