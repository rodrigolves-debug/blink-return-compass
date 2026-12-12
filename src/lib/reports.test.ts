import { describe, expect, it } from "vitest";
import { ageBand, ageDays, buildReport, normalizeReportFilters, reportSheets, type ReportPackage } from "./reports";

const now = new Date("2026-11-22T12:00:00Z");
const filters = { period: "30", carrier: "all", category: "all" };
function pkg(id: string, patch: Partial<ReportPackage> = {}): ReportPackage {
  return { id, code: `BR${id}`, carrier: "shopee", category: "devolucao", stage: "na_base", district: null, weight_kg: null, created_at: "2026-11-20T12:00:00Z", received_at: "2026-11-20T12:00:00Z", sent_at: null, confirmed_import_id: null, archived_at: null, ...patch };
}

describe("fontes de Relatórios", () => {
  it("exclui arquivados de todos os volumes operacionais", () => {
    const r = buildReport([pkg("a", { archived_at: now.toISOString() }), pkg("b")], filters, now);
    expect(r.active.length).toBe(1); expect(r.base.length).toBe(1); expect(r.received.length).toBe(1);
  });
  it("SOC exige enviado_soc e confirmed_import_id, nunca apenas data/etapa", () => {
    const r = buildReport([pkg("1", { stage: "enviado_soc", sent_at: now.toISOString() }), pkg("2", { stage: "enviado_soc", sent_at: now.toISOString(), confirmed_import_id: "proof" }), pkg("3", { confirmed_import_id: "proof", sent_at: now.toISOString() })], filters, now);
    expect(r.soc.map((p) => p.id)).toEqual(["2"]); expect(r.sent.length).toBe(1); expect(r.unproven).toBe(1);
  });
  it("SOC comprovado sem sent_at fica na situação atual, nunca no fluxo", () => {
    const r = buildReport([pkg("1", { stage: "enviado_soc", confirmed_import_id: "proof" })], filters, now);
    expect(r.soc.length).toBe(1); expect(r.sent.length).toBe(0); expect(r.undatedSoc).toBe(1);
  });
  it("fallback created_at é usado somente em na_base e identificado", () => {
    const r = buildReport([pkg("1", { received_at: null }), pkg("2", { received_at: null, stage: "enviado_soc", confirmed_import_id: "proof", sent_at: now.toISOString() })], filters, now);
    expect(r.received.map((p) => p.id)).toEqual(["1"]); expect(r.fallback.length).toBe(1); expect(r.samples.length).toBe(0);
  });
  it("legado é separado e não tem recebimento inferido nem estoque na_base", () => {
    const r = buildReport([pkg("1", { stage: "conferencia_legado", received_at: null })], filters, now);
    expect(r.legacy.length).toBe(1); expect(r.base.length).toBe(0); expect(r.received.length).toBe(0);
  });
  it("30 dias é padrão e estoque/legado antigos independem do período", () => {
    expect(normalizeReportFilters({}).period).toBe("30");
    const r = buildReport([pkg("1", { received_at: "2026-01-01T12:00:00Z" }), pkg("2", { stage: "conferencia_legado", received_at: null, created_at: "2026-01-01T12:00:00Z" })], { ...filters, period: "7" }, now);
    expect(r.received.length).toBe(0); expect(r.base.length).toBe(1); expect(r.legacy.length).toBe(1); expect(r.timeline.length).toBe(7);
  });
  it("filtros de 7, 30, 90 dias e todo período usam datas de entrada e envio separadamente", () => {
    const rows = [pkg("1", { received_at: "2026-11-01T12:00:00Z", stage: "enviado_soc", sent_at: "2026-11-21T12:00:00Z", confirmed_import_id: "proof" }), pkg("2", { received_at: "2026-09-01T12:00:00Z" }), pkg("3", { received_at: "2026-01-01T12:00:00Z" })];
    expect(buildReport(rows, { ...filters, period: "7" }, now).received.length).toBe(0);
    expect(buildReport(rows, { ...filters, period: "7" }, now).sent.length).toBe(1);
    expect(buildReport(rows, filters, now).received.length).toBe(1);
    expect(buildReport(rows, { ...filters, period: "90" }, now).received.length).toBe(2);
    expect(buildReport(rows, { ...filters, period: "all" }, now).received.length).toBe(3);
  });
  it("transportadora e categoria filtram cartões, distribuições, qualidade e insights", () => {
    const r = buildReport([pkg("1"), pkg("2", { carrier: "imile", category: "pudo", district: "Salvador", weight_kg: 1 })], { ...filters, carrier: "imile", category: "pudo" }, now);
    expect(r.active.map((p) => p.id)).toEqual(["2"]); expect(r.base.length).toBe(1); expect(r.cityFilled).toBe(1); expect(r.carriers[0]?.name).toBe("iMile"); expect(r.categories).toEqual([{ id: "pudo", name: "PUDO", value: 1 }]); expect(r.insights.every((i) => !i.includes("Shopee"))).toBe(true);
  });
  it("média e mediana usam apenas ambas as datas reais e confirmação, com amostras", () => {
    const rows = [2, 4, 6, 8].map((n) => pkg(String(n), { received_at: `2026-11-${22 - n}T12:00:00Z`, stage: "enviado_soc", sent_at: now.toISOString(), confirmed_import_id: "proof" }));
    rows.push(pkg("fallback", { received_at: null, stage: "enviado_soc", sent_at: now.toISOString(), confirmed_import_id: "proof" }));
    const r = buildReport(rows, filters, now);
    expect(r.samples).toEqual([2, 4, 6, 8]); expect(r.mean).toBe(5); expect(r.median).toBe(5);
  });
  it("sem amostras retorna ausência de média e mediana, não zero inventado", () => {
    const r = buildReport([], filters, now); expect(r.mean).toBeNull(); expect(r.median).toBeNull(); expect(r.insights).toEqual([]);
  });
  it("mais de 3 dias é estrito e faixas não se sobrepõem", () => {
    expect([0, 1, 1.5, 3, 3.1, 7, 7.1].map(ageBand)).toEqual(["1", "1", "3", "3", "7", "7", "older"]);
    const rows = [1, 3, 4, 8].map((n) => pkg(String(n), { received_at: `2026-11-${22 - n}T12:00:00Z` }));
    const r = buildReport(rows, filters, now); expect(r.old3.length).toBe(2); expect(r.old7.length).toBe(1); expect(r.bands.map((b) => b.value)).toEqual([1, 1, 1, 1]);
  });
  it("idade atual usa fallback de cadastro sem contaminar permanência confirmada", () => {
    expect(ageDays(pkg("1", { received_at: null }), now)).toBe(2);
  });
  it("cidades ausentes e peso opcional são separados; PUDO não vira Devolução", () => {
    const r = buildReport([pkg("1", { district: "  ", category: "pudo" }), pkg("2", { district: "Salvador", weight_kg: 0 })], filters, now);
    expect(r.cityFilled).toBe(1); expect(r.weightFilled).toBe(1); expect(r.cities.find((c) => c.name === "Cidade não informada")?.value).toBe(1); expect(r.categories.find((c) => c.id === "pudo")?.value).toBe(1); expect(r.categories.find((c) => c.id === "devolucao")?.value).toBe(1);
  });
  it("não duplica IDs e processa mais de 1000 linhas", () => {
    const rows = Array.from({ length: 1250 }, (_, i) => pkg(String(i)));
    const r = buildReport([...rows, pkg("0")], filters, now); expect(r.active.length).toBe(1250); expect(r.received.length).toBe(1250);
  });
  it("XLSX resumido e detalhado preserva filtros e critérios dos mesmos totais", () => {
    const r = buildReport([pkg("1"), pkg("2", { carrier: "imile" })], { ...filters, carrier: "shopee" }, now);
    const sheets = reportSheets(r); expect(sheets.find((s) => s.name === "Resumo")?.rows[0]).toEqual({ Indicador: "Recebidos no período", Valor: 1 }); expect(sheets.find((s) => s.name === "Pacotes ativos")?.rows).toHaveLength(1);
  });
  it("devolvido à transportadora sai do estoque e não entra nos totais SOC", () => {
    const r = buildReport([pkg("1"), pkg("2", { carrier: "total_express", stage: "devolvido_transportadora", sent_at: now.toISOString() }), pkg("3", { carrier: "imile", stage: "devolvido_transportadora", sent_at: "2026-01-01T12:00:00Z" })], filters, now);
    expect(r.base.map((p) => p.id)).toEqual(["1"]);
    expect(r.soc).toHaveLength(0); expect(r.sent).toHaveLength(0);
    expect(r.returned.map((p) => p.id)).toEqual(["2", "3"]);
    expect(r.returnedPeriod.map((p) => p.id)).toEqual(["2"]);
    expect(r.carriers.map((c) => [c.name, c.base, c.returned])).toEqual([["Shopee", 1, 0], ["iMile", 0, 1], ["Total Express", 0, 1]]);
    const active = reportSheets(r).find((s) => s.name === "Pacotes ativos")?.rows as Record<string, unknown>[];
    expect(active.map((x) => x["Situação"])).toEqual(["Na base", "Devolvido à Total Express", "Devolvido à iMile"]);
  });
});
