import { NO_CAF, cafDescription, type CafLink } from "./caf";
import { bahiaTime, carrierName } from "./receiving";
import { CATEGORIES, STAGES, normalizeCode, type Carrier, type PackageRow } from "./returns";

/** Máximo de códigos diferentes por pesquisa em lote. */
export const BATCH_LIMIT = 5000;
export const NOT_FOUND = "Não encontrada";

export type BatchPackage = PackageRow & { archived_at: string | null };
export type BatchScan = { id: string; carrier: Carrier; city: string; code: string; scanned_at: string; scanned_by_email: string; archived_at: string | null; archive_reason: string | null };

/** Códigos colados (um por linha ou separados por espaço, vírgula ou ponto e vírgula), normalizados e sem repetição, na ordem digitada. */
export function parseCodes(text: string) {
  const typed = text.split(/[\s,;"']+/).map(normalizeCode).filter(Boolean);
  const unique = [...new Set(typed)];
  return { codes: unique.slice(0, BATCH_LIMIT), typed: typed.length, duplicates: typed.length - unique.length, over: Math.max(0, unique.length - BATCH_LIMIT) };
}

const when = (iso: string | null | undefined) => (iso ? bahiaTime(iso, true) : "");
const blank = { Categoria: "", Cidade: "", "Registrado em": "", "Registrado por": "", "Recebido na base em": "", "Enviado ao SOC em": "", "Enviado por": "", "Comprovante SOC": "", "Peso (kg)": "", Observação: "", "Arquivado em": "", "Motivo do arquivamento": "" };

/** Colunas da CAF: só a Total Express tem vínculo; sem vínculo fica "Sem dados CAF", nunca um dado inventado. */
function cafCols(carrier: Carrier, link: CafLink | undefined, manualCaf?: string | null) {
  if (carrier !== "total_express") return { CAF: "", "Viagem CAF": "", "Cidade CAF": "", Destinatário: "", "Endereço completo": "", "Produto/Descrição": "", "Peso CAF": "", "Dados CAF": "" };
  if (!link) return { CAF: manualCaf?.trim() ?? "", "Viagem CAF": "", "Cidade CAF": "", Destinatário: "", "Endereço completo": "", "Produto/Descrição": "", "Peso CAF": "", "Dados CAF": NO_CAF };
  return { CAF: link.caf ?? "", "Viagem CAF": link.trip ?? "", "Cidade CAF": link.city ?? "", Destinatário: link.recipient ?? "", "Endereço completo": link.address ?? "", "Produto/Descrição": cafDescription(link), "Peso CAF": link.weight ?? "", "Dados CAF": "Vinculada" };
}

export type BatchRow = ReturnType<typeof packageRow>;

function packageRow(p: BatchPackage, link: CafLink | undefined) {
  return {
    Código: p.code, Origem: "Devoluções/PUDO", Transportadora: carrierName(p.carrier),
    Situação: `${STAGES[p.stage]}${p.archived_at ? " (arquivado)" : ""}`,
    ...blank,
    Categoria: CATEGORIES.find((c) => c.id === p.category)?.name ?? p.category,
    Cidade: p.district ?? "", "Registrado em": when(p.created_at), "Registrado por": p.created_by_email ?? "",
    "Recebido na base em": when(p.received_at), "Enviado ao SOC em": when(p.sent_at), "Enviado por": p.sent_by_email ?? "",
    "Comprovante SOC": p.confirmed_import_id ? "Sim" : "Não", "Peso (kg)": p.weight_kg == null ? "" : String(p.weight_kg),
    Observação: p.notes ?? "", "Arquivado em": when(p.archived_at),
    ...cafCols(p.carrier, link, p.caf),
  };
}
function scanRow(s: BatchScan, link: CafLink | undefined): BatchRow {
  return {
    Código: s.code, Origem: "Recebimento", Transportadora: carrierName(s.carrier), Situação: s.archived_at ? "Recebido (arquivado)" : "Recebido",
    ...blank, Cidade: s.city, "Registrado em": when(s.scanned_at), "Registrado por": s.scanned_by_email, "Recebido na base em": when(s.scanned_at),
    "Arquivado em": when(s.archived_at), "Motivo do arquivamento": s.archive_reason ?? "",
    ...cafCols(s.carrier, link),
  };
}
function cafOnlyRow(code: string, link: CafLink): BatchRow {
  return {
    Código: code, Origem: "CAF", Transportadora: carrierName("total_express"), Situação: link.received_at ? "Recebido" : "Não recebido na base",
    ...blank, Cidade: link.city ?? "", "Recebido na base em": when(link.received_at), "Registrado por": link.received_by ?? "",
    ...cafCols("total_express", link),
  };
}

/** Cruza os códigos pesquisados com pacotes, recebimentos e CAFs: uma linha por registro, na ordem digitada. */
export function batchResult(codes: readonly string[], packages: readonly BatchPackage[], scans: readonly BatchScan[], links: ReadonlyMap<string, CafLink>) {
  const found: BatchRow[] = [];
  const missing: string[] = [];
  const group = <T extends { code: string }>(rows: readonly T[]) => {
    const map = new Map<string, T[]>();
    for (const r of rows) map.set(r.code, [...(map.get(r.code) ?? []), r]);
    return map;
  };
  const pk = group(packages);
  const sc = group(scans);
  for (const code of codes) {
    const link = links.get(code);
    const p = [...(pk.get(code) ?? [])].sort((a, b) => a.created_at.localeCompare(b.created_at));
    const s = [...(sc.get(code) ?? [])].sort((a, b) => a.scanned_at.localeCompare(b.scanned_at));
    if (!p.length && !s.length && !link) { missing.push(code); continue; }
    found.push(...p.map((x) => packageRow(x, link)), ...s.map((x) => scanRow(x, link)));
    if (!p.length && !s.length && link) found.push(cafOnlyRow(code, link));
  }
  return { found, missing, summary: { searched: codes.length, found: codes.length - missing.length, missing: missing.length, records: found.length } };
}
export type BatchResult = ReturnType<typeof batchResult>;

/** Planilha da pesquisa corrente: abas "Encontrados" e "Não encontrados". */
export function batchSheets(result: Pick<BatchResult, "found" | "missing">) {
  return [
    { name: "Encontrados", rows: result.found.map((r) => ({ ...r })) },
    { name: "Não encontrados", rows: result.missing.map((code) => ({ Código: code, Situação: NOT_FOUND })) },
  ];
}
