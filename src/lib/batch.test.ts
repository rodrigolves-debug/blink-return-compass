import { describe, expect, it } from "vitest";
import { BATCH_LIMIT, NOT_FOUND, batchResult, batchSheets, parseCodes, type BatchPackage, type BatchScan } from "./batch";
import { NO_CAF, type CafLink } from "./caf";

const pkg = (code: string, over: Partial<BatchPackage> = {}): BatchPackage => ({ id: code, code, carrier: "total_express", category: "devolucao", stage: "na_base", district: "Jeremoabo", weight_kg: 1.5, notes: null, caf: null, created_at: "2026-12-01T12:00:00Z", created_by_email: "a@blink", received_at: "2026-12-01T12:00:00Z", sent_at: null, sent_by_email: null, shipment_id: null, batch_id: null, confirmed_import_id: null, archived_at: null, ...over });
const scan = (code: string, over: Partial<BatchScan> = {}): BatchScan => ({ id: code, carrier: "total_express", city: "Antas", code, scanned_at: "2026-12-02T13:00:00Z", scanned_by_email: "b@blink", archived_at: null, archive_reason: null, ...over });
const link: CafLink = { awb: "AMZ1TX", caf: "123", city: "Antas", recipient: "Maria", address: "Rua A, 1", weight: "2kg", description: "Tênis", trip: "Viagem 1", received_at: "2026-12-02T13:00:00Z", received_by: "b@blink" };

describe("pesquisa em lote de AWBs", () => {
  it("normaliza códigos separados por linha, espaço, vírgula e ponto e vírgula", () => {
    expect(parseCodes(" amz1tx\nintt2tx, br3 ;\t\"amz4tx\"\r\n\n").codes).toEqual(["AMZ1TX", "INTT2TX", "BR3", "AMZ4TX"]);
  });
  it("remove repetidos preservando a ordem digitada e conta o que foi colado", () => {
    expect(parseCodes("b2 A1 b2\na1;C3")).toEqual({ codes: ["B2", "A1", "C3"], typed: 5, duplicates: 2, over: 0 });
  });
  it("limita a quantidade de códigos por pesquisa e informa o excedente", () => {
    const r = parseCodes(Array.from({ length: BATCH_LIMIT + 3 }, (_, i) => `X${i}`).join("\n"));
    expect(r.codes).toHaveLength(BATCH_LIMIT);
    expect(r.over).toBe(3);
  });
  it("separa encontrados de não encontrados e resume as contagens", () => {
    const r = batchResult(["AMZ1TX", "NADA9", "BR3"], [pkg("BR3", { carrier: "shopee" })], [scan("AMZ1TX")], new Map([["AMZ1TX", link]]));
    expect(r.missing).toEqual(["NADA9"]);
    expect(r.summary).toEqual({ searched: 3, found: 2, missing: 1, records: 2 });
    expect(r.found.map((x) => [x.Código, x.Origem])).toEqual([["AMZ1TX", "Recebimento"], ["BR3", "Devoluções/PUDO"]]);
  });
  it("mostra todos os registros de um código, incluindo arquivados e comprovante SOC", () => {
    const r = batchResult(["AMZ1TX"], [pkg("AMZ1TX", { archived_at: "2026-12-05T10:00:00Z" }), pkg("AMZ1TX", { id: "2", created_at: "2026-12-06T10:00:00Z", stage: "enviado_soc", confirmed_import_id: "imp" })], [scan("AMZ1TX")], new Map());
    expect(r.found.map((x) => [x.Situação, x["Comprovante SOC"]])).toEqual([["Na base (arquivado)", "Não"], ["Enviado ao SOC", "Sim"], ["Recebido", ""]]);
    expect(r.summary).toMatchObject({ found: 1, records: 3 });
  });
  it("puxa os dados da CAF na AWB da Total e marca Sem dados CAF quando não há vínculo", () => {
    const r = batchResult(["AMZ1TX", "AMZ2TX", "BR3"], [pkg("AMZ1TX"), pkg("AMZ2TX"), pkg("BR3", { carrier: "shopee" })], [], new Map([["AMZ1TX", link]]));
    expect(r.found[0]).toMatchObject({ CAF: "123", "Viagem CAF": "Viagem 1", Destinatário: "Maria", "Endereço completo": "Rua A, 1", "Produto/Descrição": "Tênis", "Peso CAF": "2kg" });
    expect(r.found[1]).toMatchObject({ "Dados CAF": NO_CAF, Destinatário: "" });
    expect(r.found[2]).toMatchObject({ "Dados CAF": "", CAF: "" });
  });
  it("AWB que só existe na CAF aparece como encontrada, sem recebimento inventado", () => {
    const r = batchResult(["AMZ1TX"], [], [], new Map([["AMZ1TX", { ...link, received_at: null, received_by: null }]]));
    expect(r.found[0]).toMatchObject({ Origem: "CAF", Situação: "Não recebido na base", "Recebido na base em": "" });
    expect(r.missing).toEqual([]);
  });
  it("exporta abas Encontrados e Não encontrados com as mesmas colunas em todas as linhas", () => {
    const r = batchResult(["AMZ1TX", "NADA9"], [pkg("AMZ1TX")], [scan("AMZ1TX")], new Map([["AMZ1TX", link]]));
    const [found, missing] = batchSheets(r);
    expect([found?.name, missing?.name]).toEqual(["Encontrados", "Não encontrados"]);
    expect(missing?.rows).toEqual([{ Código: "NADA9", Situação: NOT_FOUND }]);
    expect(Object.keys(found?.rows[1] ?? {})).toEqual(Object.keys(found?.rows[0] ?? {}));
    expect(Object.keys(found?.rows[0] ?? {})).toEqual(expect.arrayContaining(["Código", "Origem", "Transportadora", "Categoria", "Situação", "Registrado em", "Enviado ao SOC em", "CAF", "Destinatário"]));
  });
});
