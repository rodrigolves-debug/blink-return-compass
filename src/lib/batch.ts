import { NO_CAF, cafDescription, type CafLink } from "./caf";
import { bahiaTime, carrierName } from "./receiving";
import { CATEGORIES, finalReturnName, leftBase, normalizeCode, stageLabel, type Carrier, type PackageRow } from "./returns";
import { OUTSIDE, tripAnswer } from "./scan-signal";

/** Máximo de códigos diferentes por pesquisa em lote. */
export const BATCH_LIMIT = 5000;
export const NOT_FOUND = "Não encontrada";
/** Campo que não existe no registro de origem: nunca um valor inventado. */
export const NOT_INFORMED = "Não informado";

export type BatchPackage = PackageRow & { archived_at: string | null };
export type BatchScan = { id: string; carrier: Carrier; city: string; code: string; scanned_at: string; scanned_by_email: string; archived_at: string | null; archive_reason: string | null; in_trip?: boolean | null };
/** Resumo do histórico de alterações de um pacote. */
export type BatchHistory = { count: number; last: string };

/** Códigos colados (um por linha ou separados por espaço, vírgula ou ponto e vírgula), normalizados e sem repetição, na ordem digitada. */
export function parseCodes(text: string) {
  const typed = text.split(/[\s,;"']+/).map(normalizeCode).filter(Boolean);
  const unique = [...new Set(typed)];
  return { codes: unique.slice(0, BATCH_LIMIT), typed: typed.length, duplicates: typed.length - unique.length, over: Math.max(0, unique.length - BATCH_LIMIT) };
}

const when = (iso: string | null | undefined) => (iso ? bahiaTime(iso, true) : "");
const EMPTY = {
  Código: "", Origem: "", Transportadora: "", Situação: "", "Categoria/Tipo": "", Destinatário: "", "Endereço completo": "", Cidade: "", CEP: "",
  "Produto/Descrição": "", Peso: "", "Está na viagem?": "", Sinalização: "", "Recebido na base em": "", "Bipado em": "", "Bipado por": "",
  "Devolução final": "", "Devolução final em": "", "Devolução final por": "", "Folha/comprovante": "", "Comprovante SOC": "",
  CAF: "", "Viagem CAF": "", "Cidade CAF": "", Embarcador: "", "Tipo CAF": "", "Serviço CAF": "", Rota: "", NF: "", "Observação CAF": "", "Demais campos CAF": "", "Dados CAF": "",
  Observação: "", Histórico: "", "Arquivado em": "", "Motivo do arquivamento": "",
};
export type BatchRow = typeof EMPTY;
const filled = (row: BatchRow): BatchRow => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v.trim() || NOT_INFORMED])) as BatchRow;

/** Dados da CAF: só a Total Express tem vínculo; sem vínculo fica "Sem dados CAF", nunca um dado inventado. */
function cafCols(carrier: Carrier, link: CafLink | undefined, manualCaf?: string | null): Partial<BatchRow> {
  if (carrier !== "total_express") return { "Dados CAF": "Não se aplica" };
  if (!link) return { CAF: manualCaf?.trim() ?? "", "Dados CAF": NO_CAF };
  return {
    CAF: link.caf ?? "", "Viagem CAF": link.trip ?? "", "Cidade CAF": link.city ?? "", Destinatário: link.recipient ?? "", "Endereço completo": link.address ?? "", CEP: link.postcode ?? "",
    "Produto/Descrição": cafDescription(link), Embarcador: link.shipper ?? "", "Tipo CAF": link.type ?? "", "Serviço CAF": link.service ?? "", Rota: link.route ?? "", NF: link.invoice ?? "",
    "Observação CAF": link.observation ?? "", "Demais campos CAF": (link.extra ?? []).map((x) => `${x.field}: ${x.value}`).join(" | "), "Dados CAF": "Vinculada",
  };
}
const trip = (inTrip: boolean | null | undefined) => ({ "Está na viagem?": tripAnswer(inTrip), Sinalização: inTrip === false ? OUTSIDE : "Nenhuma" });

function packageRow(p: BatchPackage, link: CafLink | undefined, history: BatchHistory | undefined): BatchRow {
  const left = leftBase(p.stage);
  return filled({
    ...EMPTY, ...cafCols(p.carrier, link, p.caf),
    Código: p.code, Origem: "Devoluções/PUDO", Transportadora: carrierName(p.carrier),
    Situação: `${stageLabel(p.stage, p.carrier)}${p.archived_at ? " (arquivado)" : ""}`,
    "Categoria/Tipo": CATEGORIES.find((c) => c.id === p.category)?.name ?? p.category,
    Cidade: p.district?.trim() || link?.city || "", Peso: p.weight_kg == null ? link?.weight ?? "" : `${p.weight_kg} kg`,
    ...trip(p.in_trip),
    "Recebido na base em": when(p.received_at), "Bipado em": when(p.created_at), "Bipado por": p.created_by_email ?? "",
    "Devolução final": left ? finalReturnName(p.carrier) : "Não — segue na base",
    "Devolução final em": left ? when(p.sent_at) : "", "Devolução final por": left ? p.sent_by_email ?? "" : "",
    "Folha/comprovante": p.stage === "devolvido_transportadora" ? p.shipment?.reference ?? "" : p.confirmed_import_id ? "Folha SOC importada" : "",
    "Comprovante SOC": p.carrier === "shopee" || p.stage === "enviado_soc" ? (p.confirmed_import_id ? "Sim" : "Não") : "Não se aplica",
    Observação: p.notes ?? "", Histórico: history ? `${history.count} ${history.count === 1 ? "registro" : "registros"} · último: ${history.last}` : "", "Arquivado em": when(p.archived_at),
  });
}
function scanRow(s: BatchScan, link: CafLink | undefined): BatchRow {
  return filled({
    ...EMPTY, ...cafCols(s.carrier, link),
    Código: s.code, Origem: "Recebimento", Transportadora: carrierName(s.carrier), Situação: s.archived_at ? "Recebido (arquivado)" : "Recebido",
    "Categoria/Tipo": "Recebimento de pacotes", Cidade: s.city, Peso: link?.weight ?? "", ...trip(s.in_trip),
    "Recebido na base em": when(s.scanned_at), "Bipado em": when(s.scanned_at), "Bipado por": s.scanned_by_email,
    "Devolução final": "Não se aplica", "Comprovante SOC": "Não se aplica",
    "Arquivado em": when(s.archived_at), "Motivo do arquivamento": s.archive_reason ?? "",
  });
}
function cafOnlyRow(code: string, link: CafLink): BatchRow {
  return filled({
    ...EMPTY, ...cafCols("total_express", link),
    Código: code, Origem: "CAF", Transportadora: carrierName("total_express"), Situação: link.received_at ? "Recebido" : "Não recebido na base",
    "Categoria/Tipo": "CAF importada", Cidade: link.city ?? "", Peso: link.weight ?? "", ...trip(true),
    "Recebido na base em": when(link.received_at), "Bipado em": when(link.received_at), "Bipado por": link.received_by ?? "",
    "Devolução final": "Não se aplica", "Comprovante SOC": "Não se aplica",
  });
}

/** Cruza os códigos pesquisados com pacotes, recebimentos e CAFs: uma linha por registro, na ordem digitada. */
export function batchResult(codes: readonly string[], packages: readonly BatchPackage[], scans: readonly BatchScan[], links: ReadonlyMap<string, CafLink>, history: ReadonlyMap<string, BatchHistory> = new Map()) {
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
    found.push(...p.map((x) => packageRow(x, link, history.get(x.id))), ...s.map((x) => scanRow(x, link)));
    if (!p.length && !s.length && link) found.push(cafOnlyRow(code, link));
  }
  return { found, missing, summary: { searched: codes.length, found: codes.length - missing.length, missing: missing.length, records: found.length, outside: found.filter((r) => r.Sinalização === OUTSIDE).length } };
}
export type BatchResult = ReturnType<typeof batchResult>;

/** Planilha da pesquisa corrente: abas "Encontrados" e "Não encontrados". */
export function batchSheets(result: Pick<BatchResult, "found" | "missing">) {
  return [
    { name: "Encontrados", rows: result.found.map((r) => ({ ...r })) },
    { name: "Não encontrados", rows: result.missing.map((code) => ({ Código: code, Situação: NOT_FOUND })) },
  ];
}
