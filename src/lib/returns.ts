import * as XLSX from "xlsx";

export type Carrier = "shopee" | "imile" | "total_express";
export type Category = "avaria" | "duplicado" | "pudo" | "devolucao";
export type Stage = "na_base" | "enviado_soc" | "conferencia_legado";

export const CARRIERS: { id: Carrier; name: string; codeLabel: string; hint: string }[] = [
  { id: "shopee", name: "Shopee", codeLabel: "BR", hint: "Ex.: BR262880476196E" },
  { id: "imile", name: "iMile", codeLabel: "AWB", hint: "Número AWB da etiqueta" },
  { id: "total_express", name: "Total Express", codeLabel: "Código", hint: "Código da etiqueta" },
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
};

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
  if (s.startsWith("DUPLICAD")) return "DUPLICADA";
  if (s.startsWith("AVARIA")) return "AVARIAS";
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
  created_at: string;
  created_by_email: string | null;
  received_at: string | null;
  sent_at: string | null;
  sent_by_email: string | null;
  shipment_id: string | null;
  batch_id: string | null;
};

export const PKG_COLS =
  "id,code,carrier,category,stage,district,weight_kg,notes,created_at,created_by_email,received_at,sent_at,sent_by_email,shipment_id,batch_id";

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
    Transportadora: CARRIERS.find((c) => c.id === p.carrier)!.name,
    Categoria: CATEGORIES.find((c) => c.id === p.category)!.name,
    Etapa: STAGES[p.stage],
    Cidade: p.district ?? "",
    "Peso (kg)": p.weight_kg ?? "",
    Observação: p.notes ?? "",
    "Recebido na base": p.received_at ? fmtDate(p.received_at) : "",
    "Bipado por": p.created_by_email ?? "",
    "Enviado ao SOC": p.sent_at ? fmtDate(p.sent_at) : "",
    "Enviado por": p.sent_by_email ?? "",
  }));
}

/* ---------- Importação e conferência da folha ---------- */

export type SheetLine = { row: number; code: string; journey: string | null; raw: Record<string, unknown> };

/** Reads a grid (header row anywhere at the top). Keeps every non-empty line; none are dropped. */
export function linesFromGrid(grid: unknown[][]): { lines: SheetLine[]; error: string | null } {
  const headerIdx = grid.findIndex((r) => r.some((c) => /tracking/i.test(String(c ?? ""))));
  if (headerIdx < 0) return { lines: [], error: "Não achei a coluna \"Tracking Number\" na planilha" };
  const header = grid[headerIdx]!.map((c) => String(c ?? "").trim());
  const codeCol = header.findIndex((h) => /tracking/i.test(h));
  const jCol = header.findIndex((h) => /journey/i.test(h));
  const lines: SheetLine[] = [];
  for (let i = headerIdx + 1; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (r.every((c) => String(c ?? "").trim() === "")) continue;
    const raw: Record<string, unknown> = {};
    header.forEach((h, k) => { raw[h || `Coluna ${k + 1}`] = r[k] ?? ""; });
    lines.push({ row: i + 1, code: normalizeCode(String(r[codeCol] ?? "")), journey: jCol >= 0 ? normalizeJourney(String(r[jCol] ?? "")) : null, raw });
  }
  return { lines, error: null };
}

export async function readSheetFile(file: File) {
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array", raw: false });
  const ws = wb.Sheets[wb.SheetNames[0]!];
  if (!ws) return { lines: [], error: "Planilha vazia" };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: "", raw: false });
  return linesFromGrid(grid);
}

export type CheckResult = "enviado" | "na_base" | "nao_encontrado" | "divergencia";
export const RESULT_LABEL: Record<CheckResult, string> = {
  enviado: "Já enviado ao SOC",
  na_base: "Ainda na base",
  nao_encontrado: "Não encontrado / não bipado",
  divergencia: "Divergências",
};

export type Checked = SheetLine & { result: CheckResult; detail: string; pkg: PackageRow | null };

/** Classifies every sheet line against scanned packages. Never changes any stage. */
export function checkSheet(lines: SheetLine[], pkgs: PackageRow[], carrier: Carrier | null): Checked[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    if (!l.code) return { ...l, result: "divergencia", detail: "Linha sem código", pkg: null };
    const prev = seen.get(l.code);
    seen.set(l.code, l.row);
    if (prev !== undefined) return { ...l, result: "divergencia", detail: `Código repetido (já na linha ${prev})`, pkg: null };
    const all = pkgs.filter((p) => p.code === l.code);
    if (!all.length) return { ...l, result: "nao_encontrado", detail: "Código não foi bipado", pkg: null };
    const same = carrier ? all.filter((p) => p.carrier === carrier) : all;
    if (!same.length) {
      const other = CARRIERS.find((c) => c.id === all[0]!.carrier)!.name;
      return { ...l, result: "divergencia", detail: `Bipado em outra transportadora (${other})`, pkg: all[0]! };
    }
    const byJourney = l.journey ? same.filter((p) => journeyType(p.category) === l.journey) : same;
    if (!byJourney.length) {
      const got = same.map((p) => journeyType(p.category)).join(", ");
      return { ...l, result: "divergencia", detail: `Journey Type na folha: ${l.journey}; no sistema: ${got}`, pkg: same[0]! };
    }
    const p = byJourney[0]!;
    if (p.stage === "conferencia_legado") return { ...l, result: "divergencia", detail: "Registro antigo aguardando conferência", pkg: p };
    if (p.stage === "enviado_soc") return { ...l, result: "enviado", detail: p.sent_at ? `Enviado em ${fmtDate(p.sent_at)}` : "Enviado (data não registrada)", pkg: p };
    return { ...l, result: "na_base", detail: "Bipado, mas ainda não enviado", pkg: p };
  });
}
