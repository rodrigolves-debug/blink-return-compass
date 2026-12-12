import type { Carrier } from "./returns";
import { CARRIERS, normalizeCode, validateCode } from "./returns";
import type { Tables } from "@/integrations/supabase/types";
import { OUTSIDE, tripColumns } from "./scan-signal";

export type ReceivingScan = Omit<Tables<"receiving_scans">, "archived_at" | "archive_reason" | "in_trip"> & { archived_at?: string | null; archive_reason?: string | null; in_trip?: boolean | null };
export const RECEIVING_CITIES = ["Antas", "Canudos", "Sítio", "Novo Triunfo", "Pedro Alexandre", "Coronel", "Jeremoabo"] as const;
export const RECEIVING_PERIODS = [{ id: "today", name: "Hoje" }, { id: "7", name: "7 dias" }, { id: "month", name: "Mês atual" }, { id: "all", name: "Todo período" }];
export type ReceivingFilters = { carrier: Carrier | "all"; city: string; period: string; day: string; search?: string };
export type Grouping = "day" | "month" | "year";
export const citiesFor = (carrier: Carrier | "all"): readonly string[] => carrier === "total_express" || carrier === "all" ? [...RECEIVING_CITIES, "Uauá"] : RECEIVING_CITIES;
export function validateReceiving(carrier: Carrier, city: string, raw: string) {
  if (!citiesFor(carrier).includes(city)) return "Escolha uma cidade disponível para esta transportadora.";
  return validateCode(carrier, normalizeCode(raw));
}
export function bahiaDay(iso: string | Date): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}
export function bahiaTime(iso: string, full = false): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", ...(full ? { year: "numeric", month: "2-digit", day: "2-digit" } as const : {}), hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}
export function receivingBounds(f: ReceivingFilters): { start: string | null; end: string } {
  const day = new Date(`${f.day}T00:00:00-03:00`);
  const end = new Date(day.getTime() + 86_400_000).toISOString();
  if (f.period === "all") return { start: null, end };
  if (f.period === "7") return { start: new Date(day.getTime() - 6 * 86_400_000).toISOString(), end };
  if (f.period === "month") return { start: new Date(`${f.day.slice(0, 7)}-01T00:00:00-03:00`).toISOString(), end };
  return { start: day.toISOString(), end };
}
export function filterReceiving(rows: readonly ReceivingScan[], f: ReceivingFilters) {
  const { start, end } = receivingBounds(f);
  return rows.filter((r) => !r.archived_at && (f.carrier === "all" || r.carrier === f.carrier) && (f.city === "all" || r.city === f.city) && (!start || new Date(r.scanned_at).getTime() >= new Date(start).getTime()) && new Date(r.scanned_at).getTime() < new Date(end).getTime());
}
export function receivingSummary(rows: readonly ReceivingScan[], grouping: Grouping) {
  rows = rows.filter((r) => !r.archived_at);
  const periods = new Map<string, number>();
  const cities = new Map<string, { carrier: Carrier; city: string; count: number; outside: number }>();
  for (const r of rows) {
    const key = bahiaDay(r.scanned_at).slice(0, grouping === "year" ? 4 : grouping === "month" ? 7 : 10);
    periods.set(key, (periods.get(key) ?? 0) + 1);
    const cityKey = `${r.carrier}:${r.city}`;
    const existing = cities.get(cityKey);
    cities.set(cityKey, { carrier: r.carrier, city: r.city, count: (existing?.count ?? 0) + 1, outside: (existing?.outside ?? 0) + (r.in_trip === false ? 1 : 0) });
  }
  return { total: rows.length, timeline: [...periods].sort(([a], [b]) => a.localeCompare(b)).map(([period, count]) => ({ period, count })), cities: [...cities.values()].sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)) };
}
export const carrierName = (carrier: Carrier) => CARRIERS.find((c) => c.id === carrier)?.name ?? carrier;
/** Uma aba por cidade, com "Está na viagem?" em cada pacote e uma aba só com os fora da viagem; `extra` acrescenta colunas (ex.: dados CAF da Total) a cada pacote. */
export function receivingSheets(rows: readonly ReceivingScan[], grouping: Grouping = "day", extra?: (r: ReceivingScan) => Record<string, string>) {
  rows = rows.filter((r) => !r.archived_at);
  const summary = receivingSummary(rows, grouping);
  const cities = [...new Set(rows.map((r) => r.city))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [
    { name: "Resumo por cidade", rows: summary.cities.map((r) => ({ Transportadora: carrierName(r.carrier), Cidade: r.city, "Quantidade de pacotes": r.count, "Fora da viagem": r.outside })) },
    ...cities.map((city) => ({ name: city, rows: rows.filter((r) => r.city === city).map((r, i) => ({ No: i + 1, Transportadora: carrierName(r.carrier), Cidade: r.city, "Código BR/AWB/Código": String(r.code), "Data e horário da bipagem": bahiaTime(r.scanned_at, true), "Bipado por": r.scanned_by_email, ...tripColumns(r.in_trip), ...extra?.(r) })) })),
    ...(rows.some((r) => r.in_trip === false) ? [{ name: "Fora da viagem", rows: rows.filter((r) => r.in_trip === false).map((r, i) => ({ No: i + 1, Transportadora: carrierName(r.carrier), Cidade: r.city, "Código BR/AWB/Código": String(r.code), "Data e horário da bipagem": bahiaTime(r.scanned_at, true), "Bipado por": r.scanned_by_email, "Está na viagem?": "NÃO", Sinalização: OUTSIDE })) }] : []),
    { name: "Volume por período", rows: summary.timeline.map((r) => ({ [grouping === "day" ? "Dia" : grouping === "month" ? "Mês" : "Ano"]: r.period, "Quantidade de pacotes": r.count })) },
    { name: "Critérios", rows: [{ Origem: "Recebimento independente; não somado a Devoluções, PUDO ou SOC", Fuso: "America/Bahia" }] },
  ];
}