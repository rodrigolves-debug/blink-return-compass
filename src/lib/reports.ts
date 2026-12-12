import { CARRIERS, CATEGORIES, fmtDate, type PackageRow } from "./returns";

export type ReportPackage = Pick<PackageRow, "id" | "code" | "carrier" | "category" | "stage" | "district" | "weight_kg" | "created_at" | "received_at" | "sent_at" | "confirmed_import_id"> & { archived_at: string | null };
export type ReportFilters = { period: string; carrier: string; category: string };
export const PERIODS = [{ id: "7", name: "7 dias" }, { id: "30", name: "30 dias" }, { id: "90", name: "90 dias" }, { id: "all", name: "Todo período" }];
export const AGE_BANDS = [{ id: "1", name: "Até 1 dia" }, { id: "3", name: "2–3 dias" }, { id: "7", name: "4–7 dias" }, { id: "older", name: "Mais de 7 dias" }];
const DAY = 86_400_000;
const stamp = (value: string | null | undefined) => value ? new Date(value).getTime() : NaN;
export const confirmedSoc = (p: ReportPackage) => p.stage === "enviado_soc" && p.confirmed_import_id != null;
export function receivedDate(p: ReportPackage) {
  if (p.stage === "conferencia_legado") return null;
  return p.received_at ?? (p.stage === "na_base" ? p.created_at : null);
}
export function ageDays(p: ReportPackage, now: Date) {
  const value = stamp(p.received_at ?? p.created_at);
  return Number.isFinite(value) ? Math.max(0, (now.getTime() - value) / DAY) : null;
}
export function ageBand(days: number | null) {
  if (days === null) return "unknown";
  if (days <= 1) return "1";
  if (days <= 3) return "3";
  if (days <= 7) return "7";
  return "older";
}
export function localDay(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function normalizeReportFilters(s: { period?: string; carrier?: string; category?: string }): ReportFilters {
  return {
    period: PERIODS.some((p) => p.id === s.period) ? s.period ?? "30" : "30",
    carrier: CARRIERS.some((c) => c.id === s.carrier) ? s.carrier ?? "all" : "all",
    category: CATEGORIES.some((c) => c.id === s.category) ? s.category ?? "all" : "all",
  };
}

/** Pure analytics: no mutations, inferred shipment dates, archived volume or PNR. */
export function buildReport(input: ReportPackage[], filters: ReportFilters, now: Date) {
  const active = [...new Map(input.filter((p) => !p.archived_at).map((p) => [p.id, p])).values()]
    .filter((p) => (filters.carrier === "all" || p.carrier === filters.carrier) && (filters.category === "all" || p.category === filters.category));
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (filters.period !== "all") start.setDate(start.getDate() - Number(filters.period) + 1);
  const inPeriod = (value: string | null | undefined) => {
    const t = stamp(value);
    return Number.isFinite(t) && t <= now.getTime() && (filters.period === "all" || t >= start.getTime());
  };
  const base = active.filter((p) => p.stage === "na_base");
  const legacy = active.filter((p) => p.stage === "conferencia_legado");
  const soc = active.filter(confirmedSoc);
  // Devolução final explícita à Total Express/iMile: fora do estoque e fora dos totais SOC.
  const returned = active.filter((p) => p.stage === "devolvido_transportadora");
  const returnedPeriod = returned.filter((p) => inPeriod(p.sent_at));
  const received = active.filter((p) => inPeriod(receivedDate(p)));
  const sent = soc.filter((p) => inPeriod(p.sent_at));
  const fallback = base.filter((p) => !p.received_at);
  const old3 = base.filter((p) => (ageDays(p, now) ?? 0) > 3);
  const old7 = base.filter((p) => (ageDays(p, now) ?? 0) > 7);
  const samples = sent.flatMap((p) => {
    const duration = (stamp(p.sent_at) - stamp(p.received_at)) / DAY;
    return Number.isFinite(duration) && duration >= 0 ? [duration] : [];
  }).sort((a, b) => a - b);
  const middle = Math.floor(samples.length / 2);
  const median = samples.length ? ((samples[middle] ?? 0) + (samples[Math.ceil(samples.length / 2) - 1] ?? 0)) / 2 : null;
  const mean = samples.length ? samples.reduce((sum, n) => sum + n, 0) / samples.length : null;
  const daily = new Map<string, { day: string; received: number; sent: number; returned: number }>();
  const addDay = (date: Date) => { const day = localDay(date); if (!daily.has(day)) daily.set(day, { day, received: 0, sent: 0, returned: 0 }); return day; };
  // Fixed periods contain zero days too; all-time avoids allocating a huge empty calendar.
  if (filters.period !== "all") {
    for (const d = new Date(start); d <= now; d.setDate(d.getDate() + 1)) addDay(d);
  }
  for (const p of received) { const d = receivedDate(p); if (d) { const row = daily.get(addDay(new Date(d))); if (row) row.received++; } }
  for (const p of sent) { if (p.sent_at) { const row = daily.get(addDay(new Date(p.sent_at))); if (row) row.sent++; } }
  for (const p of returnedPeriod) { if (p.sent_at) { const row = daily.get(addDay(new Date(p.sent_at))); if (row) row.returned++; } }
  const carriers = CARRIERS.filter((c) => filters.carrier === "all" || c.id === filters.carrier).map((c) => ({ name: c.name, base: base.filter((p) => p.carrier === c.id).length, soc: soc.filter((p) => p.carrier === c.id).length, returned: returned.filter((p) => p.carrier === c.id).length, legacy: legacy.filter((p) => p.carrier === c.id).length }));
  const categories = CATEGORIES.filter((c) => filters.category === "all" || c.id === filters.category).map((c) => ({ id: c.id, name: c.name, value: active.filter((p) => p.category === c.id).length }));
  const bands = AGE_BANDS.map((b) => ({ ...b, value: base.filter((p) => ageBand(ageDays(p, now)) === b.id).length }));
  const citiesMap = new Map<string, number>();
  for (const p of base) { const city = p.district?.trim() || "Cidade não informada"; citiesMap.set(city, (citiesMap.get(city) ?? 0) + 1); }
  const cities = [...citiesMap].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  const cityFilled = active.filter((p) => Boolean(p.district?.trim())).length;
  const weightFilled = active.filter((p) => p.weight_kg != null).length;
  const unproven = active.filter((p) => p.stage === "enviado_soc" && !confirmedSoc(p)).length;
  const undatedSoc = soc.filter((p) => !Number.isFinite(stamp(p.sent_at))).length;
  const insights: string[] = [];
  const largestCarrier = [...carriers].sort((a, b) => b.base - a.base)[0];
  const largestCategory = CATEGORIES.map((c) => ({ name: c.name, value: base.filter((p) => p.category === c.id).length })).sort((a, b) => b.value - a.value)[0];
  if (largestCarrier && largestCarrier.base > 0) insights.push(`Maior fila atual: ${largestCarrier.name}, com ${largestCarrier.base} pacotes na base. ${largestCategory && largestCategory.value > 0 ? `Maior categoria na fila: ${largestCategory.name} (${largestCategory.value}).` : ""}`);
  if (old3.length) insights.push(`Vale priorizar os ${old3.length} pacotes há mais de 3 dias na base; ${old7.length} estão há mais de 7 dias.`);
  const topCity = cities.find((c) => c.name !== "Cidade não informada");
  if (topCity) insights.push(`Maior concentração atual de pendências com cidade cadastrada: ${topCity.name}, com ${topCity.value} pacotes.`);
  if (active.length > cityFilled) insights.push(`Vale completar a cidade em ${active.length - cityFilled} registros ativos para apoiar a análise por localidade. O campo é opcional.`);
  return { active, base, legacy, soc, returned, returnedPeriod, received, sent, fallback, old3, old7, samples, mean, median, carriers, categories, bands, cities, cityFilled, weightFilled, unproven, undatedSoc, insights, timeline: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)), filters, now, start };
}
export type Report = ReturnType<typeof buildReport>;

export function reportSheets(r: Report) {
  const date = (value: string | null | undefined) => value && Number.isFinite(stamp(value)) ? fmtDate(value) : "";
  const receivedIds = new Set(r.received.map((p) => p.id));
  const sentIds = new Set(r.sent.map((p) => p.id));
  return [
    { name: "Resumo", rows: [
      { Indicador: "Recebidos no período", Valor: r.received.length },
      { Indicador: "SOC confirmado no período", Valor: r.sent.length },
      { Indicador: "Devolvidos à transportadora no período (Total Express/iMile)", Valor: r.returnedPeriod.length },
      { Indicador: "Devolvidos à transportadora (total)", Valor: r.returned.length },
      { Indicador: "Na base agora", Valor: r.base.length },
      { Indicador: "Na base há mais de 3 dias", Valor: r.old3.length },
      { Indicador: "Legado", Valor: r.legacy.length },
      { Indicador: "Média de permanência (dias)", Valor: r.mean ?? "Sem dados suficientes" },
      { Indicador: "Mediana de permanência (dias)", Valor: r.median ?? "Sem dados suficientes" },
      { Indicador: "Amostras de permanência", Valor: r.samples.length },
      { Indicador: "Ativos com cidade / sem cidade", Valor: `${r.cityFilled} / ${r.active.length - r.cityFilled}` },
      { Indicador: "Ativos com peso / sem peso", Valor: `${r.weightFilled} / ${r.active.length - r.weightFilled}` },
    ] },
    { name: "Fluxo diário", rows: r.timeline.map((d) => ({ Data: d.day, Recebidos: d.received, "SOC confirmado": d.sent, "Devolvidos à transportadora": d.returned })) },
    { name: "Transportadoras", rows: r.carriers.map((c) => ({ Transportadora: c.name, "Na base": c.base, "SOC com comprovante": c.soc, "Devolvidos à transportadora": c.returned, Legado: c.legacy })) },
    { name: "Categorias", rows: r.categories.map((c) => ({ Categoria: c.name, "Ativos atuais": c.value })) },
    { name: "Faixas de idade", rows: r.bands.map((b) => ({ Faixa: b.name, "Na base": b.value })) },
    { name: "Cidades", rows: r.cities.map((c) => ({ Cidade: c.name, "Na base": c.value })) },
    { name: "Pacotes ativos", rows: r.active.map((p) => ({
      Código: p.code, Transportadora: CARRIERS.find((c) => c.id === p.carrier)?.name ?? p.carrier,
      Categoria: CATEGORIES.find((c) => c.id === p.category)?.name ?? p.category,
      Situação: p.stage === "na_base" ? "Na base" : p.stage === "conferencia_legado" ? "Legado" : p.stage === "devolvido_transportadora" ? `Devolvido à ${CARRIERS.find((c) => c.id === p.carrier)?.name ?? p.carrier}` : confirmedSoc(p) ? "SOC com comprovante" : "Envio sem comprovante",
      Cidade: p.district?.trim() || "Cidade não informada", "Peso (kg)": p.weight_kg ?? "",
      Recebimento: date(receivedDate(p)), "Origem da data": p.stage === "conferencia_legado" ? "Legado — não inferido" : p.received_at ? "received_at" : p.stage === "na_base" ? "created_at (fallback)" : "Sem data de recebimento",
      "SOC confirmado em": confirmedSoc(p) ? date(p.sent_at) : "", "Devolvido à transportadora em": p.stage === "devolvido_transportadora" ? date(p.sent_at) : "", "Comprovante SOC": p.confirmed_import_id ?? "",
      "Recebido no período": receivedIds.has(p.id) ? "Sim" : "Não",
      "SOC no período": sentIds.has(p.id) ? "Sim" : "Não",
      "Idade na base (dias)": p.stage === "na_base" ? Number((ageDays(p, r.now) ?? 0).toFixed(2)) : "",
    })) },
    { name: "Critérios e filtros", rows: [
      { Critério: "Período", Valor: PERIODS.find((p) => p.id === r.filters.period)?.name ?? r.filters.period },
      { Critério: "Transportadora", Valor: CARRIERS.find((c) => c.id === r.filters.carrier)?.name ?? "Todas" },
      { Critério: "Categoria", Valor: CATEGORIES.find((c) => c.id === r.filters.category)?.name ?? "Todas" },
      { Critério: "Atualizado em (local)", Valor: fmtDate(r.now.toISOString()) },
      { Critério: "Fonte", Valor: "Somente packages ativos. PNR excluído. Estoque/legado/distribuições são estado atual, sem corte de período." },
      { Critério: "Entrada", Valor: "received_at; created_at somente como fallback em na_base. Legado não recebe data inferida." },
      { Critério: "SOC", Valor: "stage enviado_soc e confirmed_import_id não nulo; fluxo exige sent_at no período." },
      { Critério: "Devolução à transportadora", Valor: "stage devolvido_transportadora (Total Express/iMile), marcado por ação explícita; não entra em SOC nem em estoque." },
      { Critério: "Campos opcionais", Valor: "Cidade e peso" },
      { Critério: "Idade com fallback", Valor: r.fallback.length },
      { Critério: "SOC comprovado sem data (fora do fluxo)", Valor: r.undatedSoc },
      { Critério: "Envio sem comprovante (fora do SOC)", Valor: r.unproven },
    ] },
  ];
}