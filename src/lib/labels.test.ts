import { describe, expect, it } from "vitest";
import { labelCodeInput, labelSheets, labelTree, type LabelCode } from "./labels";

const folders = [{ id: "f2", name: "Pendências" }, { id: "f1", name: "Clientes" }];
const labels = [{ id: "l1", folder_id: "f1", name: "Retirar", color: "azul" }, { id: "l2", folder_id: "f2", name: "Endereço errado", color: "vermelho" }, { id: "l3", folder_id: "f2", name: "Aguardando", color: "amarelo" }];
const code = (id: string, label_id: string, c: string, carrier: LabelCode["carrier"] = "total_express"): LabelCode => ({ id, label_id, carrier, code: c, created_at: "2026-12-02T10:00:00Z", created_by_email: "a@blink" });
const codes = [code("1", "l2", "INTT2TX"), code("2", "l2", "INTT1TX"), code("3", "l1", "BR1", "shopee")];

describe("etiquetas em pastas", () => {
  it("organiza pastas e etiquetas em ordem alfabética com a contagem de códigos", () => {
    const tree = labelTree(folders, labels, codes);
    expect(tree.map((f) => f.name)).toEqual(["Clientes", "Pendências"]);
    expect(tree[1]!.labels.map((l) => [l.name, l.count])).toEqual([["Aguardando", 0], ["Endereço errado", 2]]);
  });
  it("normaliza o código e recusa código inválido da transportadora", () => {
    expect(labelCodeInput("total_express", " intt1 tx ")).toEqual({ code: "INTT1TX", error: null });
    expect(labelCodeInput("total_express", "").error).toBe("Informe o código");
    expect(labelCodeInput("shopee", "123456").error).not.toBeNull();
  });
  it("exporta uma aba por pasta, com dados extras só onde existem", () => {
    const sheets = labelSheets(folders, labels, codes, (c) => (c.carrier === "total_express" ? { CAF: "245" } : {}));
    expect(sheets.map((s) => s.name)).toEqual(["Clientes", "Pendências"]);
    expect(sheets[1]!.rows.map((r) => r.Código)).toEqual(["INTT1TX", "INTT2TX"]);
    expect(sheets[1]!.rows[0]).toMatchObject({ Pasta: "Pendências", Etiqueta: "Endereço errado", Transportadora: "Total Express", CAF: "245" });
    expect(sheets[0]!.rows[0]).not.toHaveProperty("CAF");
  });
  it("não repete nome de aba quando pastas têm nomes parecidos", () => {
    const s = labelSheets([{ id: "a", name: "A/B" }, { id: "b", name: "A:B" }], [], []);
    expect(new Set(s.map((x) => x.name)).size).toBe(2);
  });
});
