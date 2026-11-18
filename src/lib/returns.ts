import * as XLSX from "xlsx";

export type Carrier = "shopee" | "imile" | "total_express";
export type Category = "avaria" | "duplicado" | "pudo" | "devolucao";

export const CARRIERS: { id: Carrier; name: string; codeLabel: string; hint: string }[] = [
  { id: "shopee", name: "Shopee", codeLabel: "BR", hint: "Ex.: BR262880476196E" },
  { id: "imile", name: "iMile", codeLabel: "AWB", hint: "Número AWB da etiqueta" },
  { id: "total_express", name: "Total Express", codeLabel: "Código", hint: "Código da etiqueta" },
];

export const CATEGORIES: { id: Category; name: string; desc: string }[] = [
  { id: "devolucao", name: "Devolução", desc: "Insucesso — entregador não conseguiu entregar" },
  { id: "pudo", name: "PUDO", desc: "Coleta em ponto de retirada" },
  { id: "duplicado", name: "Duplicado", desc: "Pacote chegou em duplicidade" },
  { id: "avaria", name: "Avaria", desc: "Quebrado, vazando ou danificado — não volta na folha" },
];

/** Journey Type printed on the return sheet. Avarias are never returned on the sheet. */
export function journeyType(c: Category): string | null {
  if (c === "devolucao") return "Return";
  if (c === "pudo") return "Forward";
  if (c === "duplicado") return "DUPLICADA";
  return null;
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
  status: "pendente" | "devolvido";
  district: string | null;
  weight_kg: number | null;
  notes: string | null;
  created_at: string;
  created_by_email: string | null;
  returned_at: string | null;
  returned_by_email: string | null;
  batch_id: string | null;
};

const ORDER: Category[] = ["pudo", "devolucao", "duplicado"];

/** Rows for the official return sheet: Forward, then Return, then DUPLICADA; no avarias. */
export function sheetRows(pkgs: PackageRow[]) {
  return pkgs
    .filter((p) => journeyType(p.category))
    .sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.created_at.localeCompare(b.created_at))
    .map((p, i) => ({
      No: i + 1,
      "Tracking Number": p.code,
      District: p.district ?? "",
      "Scan Time": fmtDate(p.created_at),
      "Weight(kg)": p.weight_kg ?? "",
      "Journey Type": journeyType(p.category)!,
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
    Status: p.status === "devolvido" ? "Devolvido" : "Pendente",
    Cidade: p.district ?? "",
    "Peso (kg)": p.weight_kg ?? "",
    Observação: p.notes ?? "",
    "Bipado em": fmtDate(p.created_at),
    "Bipado por": p.created_by_email ?? "",
    "Devolvido em": p.returned_at ? fmtDate(p.returned_at) : "",
    "Devolvido por": p.returned_by_email ?? "",
  }));
}
