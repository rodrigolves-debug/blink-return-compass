import { z } from "zod";
import { citiesFor, bahiaTime } from "./receiving";
import { normalizeCode } from "./returns";

export const cafItemSchema = z.object({ awb: z.string().max(60), caf: z.string().max(80), city: z.string().max(80), recipient: z.string().max(300), address: z.string().max(1000), weight: z.string().max(60), shipper: z.string().max(300), type: z.string().max(100), service: z.string().max(100), route: z.string().max(100), invoice: z.string().max(100), postcode: z.string().max(100), observation: z.string().max(2000), description: z.string().max(500).default(""), extra: z.array(z.object({ field: z.string().max(100), value: z.string().max(1000) })).max(100) });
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
  const all = cafManifest(sources);
  const cities = [...new Set(all.map((r) => r.city))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  return [
    ...cities.map((city) => ({ name: city || "Sem cidade", rows: all.filter((r) => r.city === city).map((r) => {
      const scan = scans.get(r.awb);
      return { Viagem: name, CAF: r.caf, Cidade: r.city, AWB: String(r.awb), Situação: scan ? "Recebido" : "Pendente", Destinatário: r.recipient, Endereço: r.address, Peso: r.weight, Embarcador: r.shipper, Tipo: r.type, Serviço: r.service, Rota: r.route, NF: String(r.invoice), CEP: String(r.postcode), Observação: r.observation, "Demais campos": r.extra.map((x) => `${x.field}: ${x.value}`).join(" | "), "Bipado em": scan ? bahiaTime(scan.scanned_at, true) : "", "Bipado por": scan?.scanned_by_email ?? "" };
    }) })),
    { name: "CAFs e cabeçalhos", rows: sources.map((s) => ({ CAF: s.caf, Cidade: s.city, Arquivo: s.filename, Página: s.page, "Total de páginas": s.pages, "Total da CAF": s.total, "AWBs nesta página": s.items.length, Cabeçalho: s.header.map((h) => `${h.field}: ${h.value}`).join(" | "), Alertas: s.warnings.join(" | ") })) },
  ];
}
const strip = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const cafColumns: Record<string, string[]> = { awb: ["awb"], caf: ["caf", "numero caf", "n caf"], city: ["cidade", "municipio", "destino"], recipient: ["destinatario", "nome", "recebedor"], address: ["endereco", "logradouro"], weight: ["peso"], shipper: ["embarcador", "remetente", "cliente"], type: ["tipo"], service: ["servico"], route: ["rota"], invoice: ["nf", "nota fiscal", "nfe", "nota"], postcode: ["cep"], observation: ["observacao", "obs"], description: ["descricao", "produto", "conteudo", "descricao do produto", "mercadoria"] };
/** Lê CAFs de uma planilha sem IA: uma source por CAF; cidade reconhecida pela lista Total. */
export function parseCafRows(filename: string, rows: readonly (readonly unknown[])[]): CafSource[] {
  const text = rows.map((r) => r.map((c) => String(c ?? "").trim()));
  const head = text.findIndex((r) => r.some((c) => strip(c) === "awb"));
  if (head < 0) throw new Error("Coluna AWB não encontrada na planilha.");
  const cols = text[head]!.map(strip);
  const index = Object.fromEntries(Object.entries(cafColumns).map(([k, names]) => [k, cols.findIndex((c) => names.includes(c))]));
  const cities = citiesFor("total_express");
  const groups = new Map<string, CafSource>();
  for (const r of text.slice(head + 1)) {
    const get = (k: string) => (index[k]! >= 0 ? r[index[k]!] ?? "" : "");
    const awb = normalizeCode(get("awb")); if (!awb) continue;
    const caf = get("caf"); const rawCity = get("city");
    const city = cities.find((c) => strip(c) === strip(rawCity)) ?? "";
    const key = `${caf}|${city}`;
    let src = groups.get(key);
    if (!src) { src = { filename, caf, city, page: 1, pages: 1, total: 0, header: [], warnings: [...(!caf ? ["Informe o número da CAF."] : []), ...(!city ? [`Revise a cidade${rawCity ? ` (${rawCity})` : ""}.`] : [])], items: [] }; groups.set(key, src); }
    const extra = cols.flatMap((c, i) => !Object.values(index).includes(i) && c && r[i] ? [{ field: text[head]![i]!, value: r[i]! }] : []);
    src.items.push({ awb, caf, city, recipient: get("recipient"), address: get("address"), weight: get("weight"), shipper: get("shipper"), type: get("type"), service: get("service"), route: get("route"), invoice: get("invoice"), postcode: get("postcode"), observation: get("observation"), description: get("description"), extra });
  }
  if (!groups.size) throw new Error("Nenhum AWB encontrado na planilha.");
  return [...groups.values()];
}

export const NO_CAF = "Sem dados CAF";
export const cafLinkSchema = z.object({ awb: z.string(), caf: z.string().nullish(), city: z.string().nullish(), recipient: z.string().nullish(), address: z.string().nullish(), weight: z.string().nullish(), description: z.string().nullish(), type: z.string().nullish(), service: z.string().nullish(), extra: z.array(z.object({ field: z.string(), value: z.string() })).nullish(), trip: z.string().nullish(), received_at: z.string().nullish(), received_by: z.string().nullish() });
export type CafLink = z.infer<typeof cafLinkSchema>;
/** Descrição do produto: campo próprio, senão campo extra Produto/Descrição/Conteúdo; nunca inventa. */
export function cafDescription(l: CafLink) {
  if (l.description?.trim()) return l.description.trim();
  const x = l.extra?.find((e) => /^(descricao|produto|conteudo|mercadoria)/.test(strip(e.field)));
  return x?.value.trim() ?? "";
}
/** Colunas CAF da folha Total, com "Sem dados CAF" explícito quando a AWB não tem vínculo. */
export function cafColumnsFor(awb: string, links: ReadonlyMap<string, CafLink>, manualCaf?: string | null, scannedAt?: string | null) {
  const l = links.get(normalizeCode(awb));
  const at = l?.received_at ?? scannedAt ?? null;
  if (!l) return { CAF: manualCaf?.trim() || NO_CAF, "Recebido em": at ? bahiaTime(at, true) : "", "Produto/Descrição": NO_CAF, Peso: "", Destinatário: "", "Endereço completo": "", Cidade: "", "Dados CAF": NO_CAF };
  return { CAF: l.caf ?? "", "Recebido em": at ? bahiaTime(at, true) : "Não recebido na base", "Produto/Descrição": cafDescription(l), Peso: l.weight ?? "", Destinatário: l.recipient ?? "", "Endereço completo": l.address ?? "", Cidade: l.city ?? "", "Dados CAF": `Viagem ${l.trip ?? ""}`.trim() };
}
/** Colunas CAF para a exportação de Recebimento: só AWBs Total têm vínculo; demais ficam em branco. */
export function receivingCafColumns(links: ReadonlyMap<string, CafLink>) {
  return (r: { carrier: string; code: string }): Record<string, string> => {
    const c = cafColumnsFor(r.code, links);
    const cols = { CAF: c.CAF, "Produto/Descrição": c["Produto/Descrição"], Peso: c.Peso, Destinatário: c.Destinatário, "Endereço completo": c["Endereço completo"], "Dados CAF": c["Dados CAF"] };
    return r.carrier === "total_express" ? cols : Object.fromEntries(Object.keys(cols).map((k) => [k, ""]));
  };
}
