import { describe, expect, it } from "vitest";
import { BATCH_LIMIT, NOT_FOUND, NOT_INFORMED, batchResult, batchSheets, parseCodes, type BatchPackage, type BatchScan } from "./batch";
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
    expect(r.summary).toEqual({ searched: 3, found: 2, missing: 1, records: 2, outside: 0 });
    expect(r.found.map((x) => [x.Código, x.Origem])).toEqual([["AMZ1TX", "Recebimento"], ["BR3", "Devoluções/PUDO"]]);
  });
  it("mostra todos os registros de um código, incluindo arquivados e comprovante SOC", () => {
    const r = batchResult(["AMZ1TX"], [pkg("AMZ1TX", { archived_at: "2026-12-05T10:00:00Z" }), pkg("AMZ1TX", { id: "2", created_at: "2026-12-06T10:00:00Z", stage: "enviado_soc", confirmed_import_id: "imp" })], [scan("AMZ1TX")], new Map());
    expect(r.found.map((x) => [x.Situação, x["Comprovante SOC"]])).toEqual([["Na base (arquivado)", "Não se aplica"], ["Enviado ao SOC", "Sim"], ["Recebido", "Não se aplica"]]);
    expect(r.summary).toMatchObject({ found: 1, records: 3 });
  });
  it("puxa os dados da CAF na AWB da Total e marca Sem dados CAF quando não há vínculo", () => {
    const r = batchResult(["AMZ1TX", "AMZ2TX", "BR3"], [pkg("AMZ1TX"), pkg("AMZ2TX"), pkg("BR3", { carrier: "shopee" })], [], new Map([["AMZ1TX", link]]));
    expect(r.found[0]).toMatchObject({ CAF: "123", "Viagem CAF": "Viagem 1", Destinatário: "Maria", "Endereço completo": "Rua A, 1", "Produto/Descrição": "Tênis", "Dados CAF": "Vinculada" });
    expect(r.found[1]).toMatchObject({ "Dados CAF": NO_CAF, Destinatário: NOT_INFORMED, "Endereço completo": NOT_INFORMED });
    expect(r.found[2]).toMatchObject({ "Dados CAF": "Não se aplica", CAF: NOT_INFORMED });
  });
  it("AWB que só existe na CAF aparece como encontrada, sem recebimento inventado", () => {
    const r = batchResult(["AMZ1TX"], [], [], new Map([["AMZ1TX", { ...link, received_at: null, received_by: null }]]));
    expect(r.found[0]).toMatchObject({ Origem: "CAF", Situação: "Não recebido na base", "Recebido na base em": NOT_INFORMED });
    expect(r.missing).toEqual([]);
  });
  it("exporta abas Encontrados e Não encontrados com as mesmas colunas em todas as linhas", () => {
    const r = batchResult(["AMZ1TX", "NADA9"], [pkg("AMZ1TX")], [scan("AMZ1TX")], new Map([["AMZ1TX", link]]));
    const [found, missing] = batchSheets(r);
    expect([found?.name, missing?.name]).toEqual(["Encontrados", "Não encontrados"]);
    expect(missing?.rows).toEqual([{ Código: "NADA9", Situação: NOT_FOUND }]);
    expect(Object.keys(found?.rows[1] ?? {})).toEqual(Object.keys(found?.rows[0] ?? {}));
    expect(Object.keys(found?.rows[0] ?? {})).toEqual(expect.arrayContaining(["Código", "Origem", "Transportadora", "Categoria/Tipo", "Situação", "Destinatário", "Endereço completo", "Cidade", "CEP", "Produto/Descrição", "Peso", "Está na viagem?", "Sinalização", "Recebido na base em", "Bipado em", "Bipado por", "Devolução final", "Devolução final em", "Devolução final por", "Folha/comprovante", "CAF", "Viagem CAF", "Embarcador", "NF", "Histórico"]));
  });
  it("mostra todos os dados da CAF ligados à AWB e Não informado onde o registro não tem o campo", () => {
    const full: CafLink = { ...link, shipper: "Loja X", route: "R12", invoice: "9354", postcode: "48540-000", observation: "Frágil", type: "Entrega", service: "Expresso", extra: [{ field: "Volume", value: "1" }] };
    const r = batchResult(["AMZ1TX", "BR3"], [pkg("AMZ1TX", { weight_kg: null, district: null }), pkg("BR3", { carrier: "shopee", district: null, weight_kg: null })], [], new Map([["AMZ1TX", full]]));
    expect(r.found[0]).toMatchObject({ Destinatário: "Maria", "Endereço completo": "Rua A, 1", Cidade: "Antas", CEP: "48540-000", Peso: "2kg", Embarcador: "Loja X", Rota: "R12", NF: "9354", "Observação CAF": "Frágil", "Tipo CAF": "Entrega", "Serviço CAF": "Expresso", "Demais campos CAF": "Volume: 1", "Categoria/Tipo": "Devolução" });
    expect(r.found[1]).toMatchObject({ Destinatário: NOT_INFORMED, "Endereço completo": NOT_INFORMED, Cidade: NOT_INFORMED, Peso: NOT_INFORMED, "Produto/Descrição": NOT_INFORMED });
    expect(Object.values(r.found[1] ?? {}).every((v) => v !== "")).toBe(true);
  });
  it("sinaliza fora da viagem em pacotes e recebimentos, e SIM ou Sem romaneio nos demais", () => {
    const r = batchResult(["A1TX", "B2TX", "BR3"], [pkg("A1TX", { in_trip: false }), pkg("BR3", { carrier: "shopee", in_trip: null })], [scan("B2TX", { in_trip: false }), scan("A1TX", { in_trip: true })], new Map());
    expect(r.found.map((x) => [x.Código, x.Origem, x["Está na viagem?"], x.Sinalização])).toEqual([["A1TX", "Devoluções/PUDO", "NÃO", "FORA DA VIAGEM"], ["A1TX", "Recebimento", "SIM", "Nenhuma"], ["B2TX", "Recebimento", "NÃO", "FORA DA VIAGEM"], ["BR3", "Devoluções/PUDO", "Sem romaneio", "Nenhuma"]]);
    expect(r.summary.outside).toBe(2);
    expect(batchSheets(r)[0]?.rows[0]).toMatchObject({ "Está na viagem?": "NÃO", Sinalização: "FORA DA VIAGEM" });
  });
  it("mostra a devolução final com destino da transportadora, data, responsável, comprovante e histórico", () => {
    const sent = { sent_at: "2026-12-10T15:00:00Z", sent_by_email: "c@blink" };
    const r = batchResult(["T1TX", "I1", "BR3"], [
      pkg("T1TX", { stage: "devolvido_transportadora", ...sent, shipment: { label: "x", reference: "Manifesto 4521", kind: "devolucao_transportadora" } }),
      pkg("I1", { carrier: "imile", stage: "devolvido_transportadora", ...sent, shipment: { label: "x", reference: null, kind: "devolucao_transportadora" } }),
      pkg("BR3", { carrier: "shopee", stage: "enviado_soc", confirmed_import_id: "imp", ...sent }),
    ], [], new Map(), new Map([["T1TX", { count: 2, last: "Devolvido à Total Express em 10/12/2026 por c@blink" }]]));
    expect(r.found.map((x) => [x.Situação, x["Devolução final"], x["Devolução final por"], x["Folha/comprovante"]])).toEqual([
      ["Devolvido à Total Express", "Devolvido à Total Express", "c@blink", "Manifesto 4521"],
      ["Devolvido à iMile", "Devolvido à iMile", "c@blink", NOT_INFORMED],
      ["Enviado ao SOC", "Enviado ao SOC (Simões Filho)", "c@blink", "Folha SOC importada"],
    ]);
    expect(r.found[0]?.["Devolução final em"]).toContain("10/12/2026");
    expect(r.found[0]?.Histórico).toBe("2 registros · último: Devolvido à Total Express em 10/12/2026 por c@blink");
    expect(batchResult(["A1TX"], [pkg("A1TX")], [], new Map()).found[0]).toMatchObject({ "Devolução final": "Não — segue na base", "Devolução final em": NOT_INFORMED });
  });
});
