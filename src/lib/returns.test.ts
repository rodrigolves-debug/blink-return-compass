import { describe, expect, it, vi } from "vitest";
import { checkSheet, generateSheet, journeyType, linesFromGrid, pnrConfirmed, readSheetBytes, sheetRows, type PackageRow } from "./returns";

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
  it("nenhuma ocorrência repetida pode ser baixada", () => expect(out[0]?.result).toBe("divergencia"));
  it("ainda na base", () => expect(out[1]?.result).toBe("na_base"));
  it("não encontrado", () => expect(out[2]?.result).toBe("nao_encontrado"));
  it("código repetido é divergência", () => expect(out[3]?.result).toBe("divergencia"));
  it("Journey Type diferente é divergência", () => expect(out[4]?.result).toBe("divergencia"));
  it("registro legado permanece em conferência", () => {
    const r = checkSheet(lines.slice(0, 1), [pkg("1", "BR1", "devolucao", { stage: "conferencia_legado" })], "shopee");
    expect(r[0]?.result).toBe("legado");
  });
  it("outra transportadora é divergência", () => {
    const r = checkSheet(lines.slice(1, 2), [pkg("2", "BR2", "devolucao", { carrier: "imile" })], "shopee");
    expect(r[0]?.result).toBe("divergencia");
  });
});

describe("gerar não é confirmar", () => {
  it("o fluxo de geração baixa arquivo sem alterar etapa, data, responsável ou comprovante", () => {
    const packages = [pkg("1", "BR1", "avaria"), pkg("2", "BR2", "pudo", { stage: "enviado_soc", confirmed_import_id: "proof" })];
    const before = structuredClone(packages);
    const download = vi.fn();
    expect(generateSheet(packages, download)).toBe(1);
    expect(download).toHaveBeenCalledWith("folha-soc.xlsx", [{ name: "Folha SOC", rows: [expect.objectContaining({ "Tracking Number": "BR1", "Journey Type": "AVARIAS" })] }]);
    expect(packages).toEqual(before);
    expect(packages[0]?.stage).toBe("na_base");
    expect(packages[0]?.sent_at).toBeNull();
  });
  it("somente códigos presentes e conciliados são elegíveis para confirmar", () => {
    const packages = [pkg("1", "BR1", "devolucao"), pkg("2", "BR2", "pudo"), pkg("3", "BR3", "avaria")];
    const { lines } = linesFromGrid([["Tracking Number", "Journey Type"], ["BR1", "Return"], ["BR2", "Return"], ["BR9", "AVARIAS"]]);
    const eligible = checkSheet(lines, packages, "shopee").filter((r) => r.result === "na_base").map((r) => r.pkg?.id);
    expect(eligible).toEqual(["1"]);
    expect(packages[2]?.stage).toBe("na_base");
  });
  it("Journey Type ausente não permite baixa", () => {
    expect(checkSheet([{ row: 2, code: "BR1", journey: null, raw: {} }], [pkg("1", "BR1", "devolucao")], "shopee")[0]?.result).toBe("divergencia");
  });
  it("transportadora escrita na linha também precisa conferir", () => {
    expect(checkSheet([{ row: 2, code: "BR1", journey: "Return", carrier: "imile", raw: {} }], [pkg("1", "BR1", "devolucao")], "shopee")[0]?.result).toBe("divergencia");
  });
  it("Journey Type com sufixo desconhecido não é conciliado", () => {
    const { lines } = linesFromGrid([["Tracking Number", "Journey Type"], ["BR1", "AVARIAS INVALIDO"]]);
    expect(checkSheet(lines, [pkg("1", "BR1", "avaria")], "shopee")[0]?.result).toBe("divergencia");
  });
  it("envio antigo sem prova não conta como confirmação válida", () => {
    expect(checkSheet([{ row: 2, code: "BR1", journey: "Return", raw: {} }], [pkg("1", "BR1", "devolucao", { stage: "enviado_soc" })], "shopee")[0]?.result).toBe("sem_comprovante");
  });
  it("envio já comprovado é idempotente na prévia", () => {
    expect(checkSheet([{ row: 2, code: "BR1", journey: "Return", raw: {} }], [pkg("1", "BR1", "devolucao", { stage: "enviado_soc", confirmed_import_id: "proof" })], "shopee")[0]?.result).toBe("enviado");
  });
});

describe("conciliação PNR", () => {
  it("somente enviado_soc com comprovação válida é baixado", () => {
    expect(pnrConfirmed("BR1", "shopee", [pkg("1", "BR1", "devolucao", { stage: "enviado_soc", confirmed_import_id: "proof" })])).toBe(true);
  });
  it("na base continua pendente mesmo que exista referência", () => {
    expect(pnrConfirmed("BR1", "shopee", [pkg("1", "BR1", "devolucao", { confirmed_import_id: "proof" })])).toBe(false);
  });
  it("legado continua pendente", () => {
    expect(pnrConfirmed("BR1", "shopee", [pkg("1", "BR1", "devolucao", { stage: "conferencia_legado" })])).toBe(false);
  });
  it("envio antigo sem comprovante continua pendente", () => {
    expect(pnrConfirmed("BR1", "shopee", [pkg("1", "BR1", "devolucao", { stage: "enviado_soc" })])).toBe(false);
  });
  it("mesmo código em transportadora diferente não é baixado", () => {
    expect(pnrConfirmed("BR1", "imile", [pkg("1", "BR1", "devolucao", { stage: "enviado_soc", confirmed_import_id: "proof" })])).toBe(false);
  });
});

describe("arquivos de importação", () => {
  it("reconhece SPX Tracking Number e concilia Return e Forward sem alterar os pacotes", () => {
    const packages = [pkg("1", "BR2636055547699", "devolucao"), pkg("2", "BR263203415891Q", "pudo")];
    const before = structuredClone(packages);
    const parsed = linesFromGrid([
      ["No", "SPX Tracking Number", "District", "Scan Time", "Weight(kg)", "Journey Type"],
      [1, "BR2636055547699", "Jeremoabo", "20-09-2026 13:01", 7.938, "Return"],
      [2, "BR263203415891Q", "Rio de Janeiro", "19-09-2026 14:52", 2, "Forward"],
      [3, "", "", "", "", ""],
    ]);
    expect(parsed.error).toBeNull();
    expect(parsed.lines.map((l) => l.code)).toEqual(["BR2636055547699", "BR263203415891Q", ""]);
    expect(checkSheet(parsed.lines, packages, "shopee").map((r) => r.result)).toEqual(["na_base", "na_base", "divergencia"]);
    expect(packages).toEqual(before);
  });
  it("CSV preserva identificador com zeros e observação com quebra de linha", () => {
    const result = readSheetBytes(new TextEncoder().encode('Tracking Number,Journey Type,Observação\n00123,Return,"linha 1\nlinha 2"'), "folha.csv");
    expect(result.lines[0]?.code).toBe("00123");
    expect(result.lines[0]?.raw['3: Observação']).toBe("linha 1\nlinha 2");
    expect(result.lines).toHaveLength(1);
  });
  it("CSV inválido rejeita aspas não fechadas", () => {
    expect(() => readSheetBytes(new TextEncoder().encode('Tracking Number,Journey Type\n"BR1,Return'), "folha.csv")).toThrow("CSV inválido");
  });
  it("PNR permite folha só com código", () => {
    expect(linesFromGrid([["Código"], ["BR1"]], "pnr").lines[0]?.code).toBe("BR1");
  });
});

describe("folha Total Express", () => {
  it("usa colunas AWB, CAF e OBSERVAÇÃO", async () => {
    const { totalSheetRows } = await import("./returns");
    expect(totalSheetRows([{ code: "INTT102227394TX", caf: "24458800", notes: null, created_at: "2026-11-25T10:00:00Z" }])).toEqual([{ AWB: "INTT102227394TX", CAF: "24458800", "OBSERVAÇÃO": "", "Está na viagem?": "Sem romaneio", Sinalização: "" }]);
  });
});

describe("devolução final à transportadora", () => {
  it("cada transportadora tem o próprio destino: Shopee é SOC, Total Express e iMile são devolução à transportadora", async () => {
    const { finalReturnName, stageLabel, leftBase } = await import("./returns");
    expect(finalReturnName("shopee")).toBe("Enviado ao SOC (Simões Filho)");
    expect(finalReturnName("total_express")).toBe("Devolvido à Total Express");
    expect(finalReturnName("imile")).toBe("Devolvido à iMile");
    expect(stageLabel("devolvido_transportadora", "imile")).toBe("Devolvido à iMile");
    expect(stageLabel("na_base", "imile")).toBe("Na base");
    expect([leftBase("na_base"), leftBase("conferencia_legado"), leftBase("enviado_soc"), leftBase("devolvido_transportadora")]).toEqual([false, false, true, true]);
  });
  it("gerar folha ignora pacotes já devolvidos e nunca altera a etapa", () => {
    const pkgs = [pkg("1", "A1", "devolucao", { carrier: "imile" }), pkg("2", "A2", "devolucao", { carrier: "imile", stage: "devolvido_transportadora" })];
    const download = vi.fn();
    expect(generateSheet(pkgs, download)).toBe(1);
    expect(pkgs.map((p) => p.stage)).toEqual(["na_base", "devolvido_transportadora"]);
  });
  it("exportação mostra destino, data, responsável, comprovante e Está na viagem?", async () => {
    const { fullRows } = await import("./returns");
    const rows = fullRows([
      pkg("1", "T1TX", "devolucao", { carrier: "total_express", stage: "devolvido_transportadora", sent_at: "2026-12-10T15:00:00Z", sent_by_email: "c@blink", in_trip: false, shipment: { label: "x", reference: "Manifesto 4521", kind: "devolucao_transportadora" } }),
      pkg("2", "T2TX", "devolucao", { carrier: "total_express", in_trip: true }),
    ]);
    expect(rows[0]).toMatchObject({ Etapa: "Devolvido à Total Express", "Devolução final": "Devolvido à Total Express", "Devolução final por": "c@blink", "Folha/comprovante": "Manifesto 4521", "Está na viagem?": "NÃO", Sinalização: "FORA DA VIAGEM" });
    expect(rows[0]?.["Devolução final em"]).not.toBe("");
    expect(rows[1]).toMatchObject({ Etapa: "Na base", "Devolução final": "Não — na base", "Devolução final em": "", "Está na viagem?": "SIM", Sinalização: "" });
  });
  it("folha SOC nunca baixa um pacote já devolvido à transportadora", () => {
    const r = checkSheet([{ row: 2, code: "A1", journey: "Return", raw: {} }], [pkg("1", "A1", "devolucao", { carrier: "imile", stage: "devolvido_transportadora" })], "imile");
    expect(r[0]).toMatchObject({ result: "divergencia", detail: "Já devolvido à transportadora; não será alterado" });
  });
});
