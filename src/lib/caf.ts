import { z } from "zod";
import { citiesFor, bahiaTime } from "./receiving";
import { normalizeCode } from "./returns";

export const cafItemSchema = z.object({ awb: z.string().max(60), caf: z.string().max(80), city: z.string().max(80), recipient: z.string().max(300), address: z.string().max(1000), weight: z.string().max(60), shipper: z.string().max(300), type: z.string().max(100), service: z.string().max(100), route: z.string().max(100), invoice: z.string().max(100), postcode: z.string().max(100), observation: z.string().max(2000), extra: z.array(z.object({ field: z.string().max(100), value: z.string().max(1000) })).max(100) });
export const cafSourceSchema = z.object({ filename: z.string().max(200), caf: z.string().max(80), city: z.string().max(80), page: z.number().int().min(1), pages: z.number().int().min(1).max(500), total: z.number().int().min(0), header: z.array(z.object({ field: z.string().max(100), value: z.string().max(1000) })).max(100), warnings: z.array(z.string().max(500)).max(100), items: z.array(cafItemSchema).max(10000) });
export type CafItem = z.infer<typeof cafItemSchema>;
export type CafSource = z.infer<typeof cafSourceSchema>;
export const cafDocumentSchema = z.object({ sources: z.array(cafSourceSchema).min(1).max(100) });
export function isCafAwb(raw: string) { return /^[A-Z][A-Z0-9-]{2,59}$/.test(normalizeCode(raw)); }
export function cafFeedback(status: "success" | "invalid" | "outside" | "duplicate" | "city" | "closed") {
  return { success: status === "success", error: status !== "success" && status !== "outside", warning: status === "outside" };
}
export function validateCafSources(sources: readonly CafSource[]): string | null {
  const items = sources.flatMap((s) => s.items);
  if (!items.length) return "Nenhum AWB encontrado. Revise as CAFs.";
  const seen = new Set<string>();
  for (const s of sources) {
    if (!s.caf.trim() || !citiesFor("total_express").includes(s.city)) return "Revise o número da CAF e a cidade de cada página.";
    const group = sources.filter((x) => x.caf === s.caf);
    if (group.some((x) => x.pages !== s.pages || x.total !== s.total || x.city !== s.city)) return `Cabeçalhos divergentes na CAF ${s.caf}.`;
    if (new Set(group.map((x) => x.page)).size !== s.pages || group.length !== s.pages || group.some((x) => x.page > s.pages)) return `CAF ${s.caf}: faltam páginas ou há páginas repetidas (${group.length} de ${s.pages}).`;
    if (s.total > 0 && group.reduce((n, x) => n + x.items.length, 0) !== s.total) return `CAF ${s.caf}: quantidade de AWBs diferente do total do cabeçalho (${s.total}).`;
    for (const item of s.items) {
      const awb = normalizeCode(item.awb);
      if (!isCafAwb(awb)) return `AWB inválido: ${item.awb || "vazio"}. Não use CEP ou NF.`;
      if (seen.has(awb)) return `AWB duplicado nas CAFs: ${awb}.`;
      seen.add(awb);
    }
  }
  return null;
}
export function cafManifest(sources: readonly CafSource[]) { return sources.flatMap((s) => s.items.map((r) => ({ ...r, awb: normalizeCode(r.awb), caf: s.caf, city: s.city }))); }
export type CafMatch = { code: string; scanned_at: string; scanned_by_email: string };
export function cafSheets(name: string, sources: readonly CafSource[], matches: readonly CafMatch[]) {
  const scans = new Map(matches.map((m) => [m.code, m]));
  return [
    { name: "Pacotes CAF", rows: cafManifest(sources).map((r) => {
      const scan = scans.get(r.awb);
      return { Viagem: name, CAF: r.caf, Cidade: r.city, AWB: String(r.awb), Situação: scan ? "Recebido" : "Pendente", Destinatário: r.recipient, Endereço: r.address, Peso: r.weight, Embarcador: r.shipper, Tipo: r.type, Serviço: r.service, Rota: r.route, NF: String(r.invoice), CEP: String(r.postcode), Observação: r.observation, "Demais campos": r.extra.map((x) => `${x.field}: ${x.value}`).join(" | "), "Bipado em": scan ? bahiaTime(scan.scanned_at, true) : "", "Bipado por": scan?.scanned_by_email ?? "" };
    }) },
    { name: "CAFs e cabeçalhos", rows: sources.map((s) => ({ CAF: s.caf, Cidade: s.city, Arquivo: s.filename, Página: s.page, "Total de páginas": s.pages, "Total da CAF": s.total, "AWBs nesta página": s.items.length, Cabeçalho: s.header.map((h) => `${h.field}: ${h.value}`).join(" | "), Alertas: s.warnings.join(" | ") })) },
  ];
}