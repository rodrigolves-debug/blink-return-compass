import * as XLSX from "xlsx";
import Papa from "papaparse";
import { tripColumns } from "./scan-signal";

export type Carrier = "shopee" | "imile" | "total_express";
export type Category = "avaria" | "duplicado" | "pudo" | "devolucao";
export type Stage = "na_base" | "enviado_soc" | "conferencia_legado" | "devolvido_transportadora";

export const CARRIERS: { id: Carrier; name: string; codeLabel: string; hint: string }[] = [
  { id: "shopee", name: "Shopee", codeLabel: "BR", hint: "Ex.: BR262880476196E" },
  { id: "imile", name: "iMile", codeLabel: "AWB", hint: "Número AWB da etiqueta" },
  { id: "total_express", name: "Total Express", codeLabel: "AWB", hint: "Ex.: INTT102227394TX" },
];

export const CATEGORIES: { id: Category; name: string; desc: string }[] = [
  { id: "devolucao", name: "Devolução", desc: "Insucesso — entregador devolveu à base" },
  { id: "pudo", name: "PUDO", desc: "Chegou do ponto de retirada" },
  { id: "duplicado", name: "Duplicado", desc: "Pacote chegou em duplicidade" },
  { id: "avaria", name: "Avaria", desc: "Quebrado, vazando ou danificado" },
];

/** Categories handled in the Devoluções module; PUDO has its own module. */
export const RETURN_CATS: Category[] = ["devolucao", "duplicado", "avaria"];
export const PUDO_CATS: Category[] = ["pudo"];

export const STAGES: Record<Stage, string> = {
  na_base: "Na base",
  enviado_soc: "Enviado ao SOC",
  conferencia_legado: "Em conferência (legado)",
  devolvido_transportadora: "Devolvido à transportadora",
};

/** Kind dos registros de devolução final em return_batches. */
export const CARRIER_RETURN_KIND = "devolucao_transportadora";
/** Saiu da base em definitivo: Shopee vai ao SOC (só com folha importada); Total Express e iMile recebem devolução explícita. */
export const leftBase = (stage: Stage) => stage === "enviado_soc" || stage === "devolvido_transportadora";
/** Nome da devolução final de cada transportadora. */
export function finalReturnName(carrier: Carrier) {
  return carrier === "shopee" ? "Enviado ao SOC (Simões Filho)" : `Devolvido à ${CARRIERS.find((c) => c.id === carrier)?.name ?? carrier}`;
}
export function stageLabel(stage: Stage, carrier: Carrier) {
  return stage === "devolvido_transportadora" ? finalReturnName(carrier) : STAGES[stage];
}

/** Journey Type printed on the SOC sheet. Every category goes on the sheet. */
export function journeyType(c: Category): string {
  if (c === "devolucao") return "Return";
  if (c === "pudo") return "Forward";
  if (c === "duplicado") return "DUPLICADA";
  return "AVARIAS";
}

export function normalizeJourney(j: string | null | undefined): string | null {
  const s = (j ?? "").trim().toUpperCase();
  if (!s) return null;
  if (s === "RETURN") return "Return";
  if (s === "FORWARD") return "Forward";
  if (s === "DUPLICADA") return "DUPLICADA";
  if (s === "AVARIAS") return "AVARIAS";
  return s;
}

export function normalizeCode(raw: string) {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}

export function validateCode(carrier: Carrier, code: string): string | null {
  if (code.length < 3) return "Código muito curto";
  if (code.length > 60) return "Código muito longo";
  if (!/^[A-Z0-9-]+$/.test(code)) return "Use apenas letras e números";
  if (carrier === "shopee" && !code.startsWith("BR")) return "Código Shopee deve começar com BR";
  return null;
}

export type PackageRow = {
  id: string;
  code: string;
  carrier: Carrier;
  category: Category;
  stage: Stage;
  district: string | null;
  weight_kg: number | null;
  notes: string | null;
  caf?: string | null;
  created_at: string;
  created_by_email: string | null;
  received_at: string | null;
  sent_at: string | null;
  sent_by_email: string | null;
  shipment_id: string | null;
  batch_id: string | null;
  confirmed_import_id?: string | null;
  /** true = AWB em CAF confirmada na bipagem; false = fora da viagem; null = sem romaneio. */
  in_trip?: boolean | null;
  /** Registro da saída da base (devolução final ou lote antigo). */
  shipment?: { label: string; reference: string | null; kind: string } | null;
};

export const PKG_COLS =
  "id,code,carrier,category,stage,district,weight_kg,notes,caf,created_at,created_by_email,received_at,sent_at,sent_by_email,shipment_id,batch_id,confirmed_import_id,in_trip,shipment:return_batches!packages_shipment_id_fkey(label,reference,kind)";

const ORDER: Category[] = ["pudo", "devolucao", "duplicado", "avaria"];

/** Rows for the SOC sheet: Forward, Return, DUPLICADA, AVARIAS. */
export function sheetRows(pkgs: Pick<PackageRow, "code" | "category" | "district" | "weight_kg" | "created_at">[]) {
  return [...pkgs]
    .sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.created_at.localeCompare(b.created_at))
    .map((p, i) => ({
      No: i + 1,
      "Tracking Number": p.code,
      District: p.district ?? "",
      "Scan Time": fmtDate(p.created_at),
      "Weight(kg)": p.weight_kg ?? "",
      "Journey Type": journeyType(p.category),
    }));
}

/** Total Express sheet model: AWB, CAF, OBSERVAÇÃO. */
export function totalSheetRows<P extends Pick<PackageRow, "code" | "caf" | "notes" | "created_at"> & { received_at?: string | null; in_trip?: boolean | null }>(pkgs: P[], cafColumns?: (p: P) => Record<string, string>) {
  return [...pkgs].sort((a, b) => a.created_at.localeCompare(b.created_at)).map((p) => ({ ...(cafColumns ? { AWB: p.code, ...cafColumns(p) } : { AWB: p.code, CAF: p.caf ?? "" }), "OBSERVAÇÃO": p.notes ?? "", ...tripColumns(p.in_trip) }));
}

export function fmtDate(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function exportXlsx(filename: string, sheets: { name: string; rows: Record<string, unknown>[] }[]) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length ? s.rows : [{ Info: "Sem registros" }]);
    const keys = Object.keys(s.rows[0] ?? { Info: "" });
    ws["!cols"] = keys.map((k) => ({ wch: Math.max(k.length + 2, ...s.rows.map((r) => String(r[k] ?? "").length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

export function fullRows(pkgs: PackageRow[]) {
  return pkgs.map((p) => ({
    Código: p.code,
    Transportadora: CARRIERS.find((c) => c.id === p.carrier)?.name ?? p.carrier,
    Categoria: CATEGORIES.find((c) => c.id === p.category)?.name ?? p.category,
    Etapa: stageLabel(p.stage, p.carrier),
    Cidade: p.district ?? "",
    "Peso (kg)": p.weight_kg ?? "",
    Observação: p.notes ?? "",
    "Recebido na base": p.received_at ? fmtDate(p.received_at) : "",
    "Bipado por": p.created_by_email ?? "",
    ...tripColumns(p.in_trip),
    "Devolução final": leftBase(p.stage) ? finalReturnName(p.carrier) : "Não — na base",
    "Devolução final em": leftBase(p.stage) && p.sent_at ? fmtDate(p.sent_at) : "",
    "Devolução final por": leftBase(p.stage) ? p.sent_by_email ?? "" : "",
    "Folha/comprovante": p.stage === "devolvido_transportadora" ? p.shipment?.reference ?? "" : p.confirmed_import_id ? "Folha SOC importada" : "",
  }));
}

/* ---------- Importação e conferência da folha ---------- */

export type SheetLine = { row: number; code: string; journey: string | null; carrier?: string | null; raw: Record<string, unknown> };

const CODE_HEADER = /^(?:spx\s+)?tracking(?:\s+number)?$|^(?:código|codigo|br|awb)$/i;
const isCodeHeader = (value: unknown) => CODE_HEADER.test(String(value ?? "").trim());

/** Keeps every non-empty row and positional raw headings, including repeated headings. */
export function linesFromGrid(grid: unknown[][], kind: "soc" | "pnr" = "soc"): { lines: SheetLine[]; error: string | null } {
  const headerIdx = grid.findIndex((r) => r.some(isCodeHeader));
  const headerCells = grid[headerIdx];
  if (!headerCells) return { lines: [], error: 'Não achei a coluna "Tracking Number" ou "Código"' };
  const header = headerCells.map((c) => String(c ?? "").trim());
  const codeCol = header.findIndex(isCodeHeader);
  const jCol = header.findIndex((h) => /journey/i.test(h));
  const carrierCol = header.findIndex((h) => /^(carrier|transportadora)$/i.test(h));
  if (kind === "soc" && jCol < 0) return { lines: [], error: 'A folha SOC precisa da coluna "Journey Type"' };
  const lines: SheetLine[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (r.every((c) => String(c ?? "").trim() === "")) continue;
    const raw: Record<string, unknown> = {};
    header.forEach((h, k) => { raw[`${k + 1}: ${h || "Coluna"}`] = r[k] ?? ""; });
    const carrierText = carrierCol < 0 ? "" : String(r[carrierCol] ?? "").trim();
    const carrier = carrierText ? CARRIERS.find((c) => c.id === carrierText.toLowerCase() || c.name.toLowerCase() === carrierText.toLowerCase())?.id ?? carrierText : null;
    lines.push({ row: i + 1, code: normalizeCode(String(r[codeCol] ?? "")), journey: jCol >= 0 ? normalizeJourney(String(r[jCol] ?? "")) : null, carrier, raw });
  }
  if (lines.length > 5000) return { lines: [], error: "Limite de 5.000 linhas por arquivo" };
  return { lines, error: lines.length ? null : "Planilha sem linhas de dados" };
}

export function readSheetBytes(bytes: Uint8Array, filename: string, kind: "soc" | "pnr" = "soc") {
  if (bytes.byteLength > 10_000_000) throw new Error("Arquivo maior que 10 MB");
  if (/\.(csv|tsv)$/i.test(filename)) {
    const parsed = Papa.parse<string[]>(new TextDecoder().decode(bytes), { dynamicTyping: false });
    const issue = parsed.errors.find((e) => e.code !== "UndetectableDelimiter");
    if (issue) throw new Error(`CSV inválido: ${issue.message}`);
    return linesFromGrid(parsed.data, kind);
  }
  const wb = XLSX.read(bytes, { type: "array", raw: false });
  const name = wb.SheetNames[0];
  const ws = name ? wb.Sheets[name] : undefined;
  if (!ws) return { lines: [], error: "Planilha vazia" };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: false });
  return linesFromGrid(grid, kind);
}

export async function readSheetFile(file: File, kind: "soc" | "pnr" = "soc") {
  return readSheetBytes(new Uint8Array(await file.arrayBuffer()), file.name, kind);
}

export type CheckResult = "enviado" | "na_base" | "nao_encontrado" | "divergencia" | "legado" | "sem_comprovante";
export const RESULT_LABEL: Record<CheckResult, string> = {
  enviado: "Já enviado ao SOC", na_base: "Na base", nao_encontrado: "Não encontrado / não bipado",
  divergencia: "Divergência", legado: "Legado", sem_comprovante: "Envio sem comprovante",
};
export type Checked = SheetLine & { result: CheckResult; detail: string; pkg: PackageRow | null };

/** Preview only. The database revalidates every line at confirmation time. */
export function checkSheet(lines: SheetLine[], pkgs: PackageRow[], carrier: Carrier | null): Checked[] {
  const occurrences = new Map<string, number>();
  const byCode = new Map<string, PackageRow[]>();
  for (const line of lines) occurrences.set(line.code, (occurrences.get(line.code) ?? 0) + 1);
  for (const p of pkgs) {
    const group = byCode.get(p.code);
    if (group) group.push(p);
    else byCode.set(p.code, [p]);
  }
  return lines.map((l) => {
    const fail = (result: CheckResult, detail: string, pkg: PackageRow | null = null): Checked => ({ ...l, result, detail, pkg });
    if (!l.code) return fail("divergencia", "Linha sem código");
    if ((occurrences.get(l.code) ?? 0) > 1) return fail("divergencia", "Código repetido; nenhuma ocorrência será baixada");
    if (!carrier || (l.carrier && l.carrier !== carrier)) return fail("divergencia", "Transportadora não corresponde à folha");
    const all = byCode.get(l.code) ?? [];
    if (!all.length) return fail("nao_encontrado", "Código não foi bipado");
    const same = all.filter((p) => p.carrier === carrier);
    if (!same.length) return fail("divergencia", "Bipado em outra transportadora");
    if (!l.journey) return fail("divergencia", "Journey Type ausente");
    const matches = same.filter((p) => journeyType(p.category) === l.journey);
    const p = matches[0];
    if (matches.length !== 1 || !p) return fail("divergencia", "Journey Type divergente ou pacote ambíguo");
    if (p.stage === "devolvido_transportadora") return fail("divergencia", "Já devolvido à transportadora; não será alterado", p);
    if (p.stage === "conferencia_legado") return fail("legado", "Registro antigo preservado, sem baixa", p);
    if (p.stage === "enviado_soc") return fail(p.confirmed_import_id ? "enviado" : "sem_comprovante", p.confirmed_import_id ? "Já confirmado; não será alterado" : "Envio anterior sem prova; esta folha poderá comprová-lo", p);
    return fail("na_base", "Será confirmado somente após confirmar a importação", p);
  });
}

export function pnrConfirmed(code: string, carrier: Carrier, pkgs: PackageRow[]) {
  return pkgs.some((p) => p.code === code && p.carrier === carrier && p.stage === "enviado_soc" && Boolean(p.confirmed_import_id));
}

/** Generation has no database dependency and never mutates package objects. */
export function generateSheet(pkgs: PackageRow[], download = exportXlsx, filename = "folha-soc.xlsx", cafColumns?: (p: PackageRow) => Record<string, string>) {
  const base = pkgs.filter((p) => p.stage === "na_base");
  const total = base.length > 0 && base.every((p) => p.carrier === "total_express");
  download(filename, [total ? { name: "Folha Total Express", rows: totalSheetRows(base, cafColumns) } : { name: "Folha SOC", rows: sheetRows(base) }]);
  return base.length;
}
