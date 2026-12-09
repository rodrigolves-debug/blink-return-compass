import { CARRIERS, normalizeCode, validateCode, type Carrier } from "./returns";
import { bahiaTime } from "./receiving";

export const LABEL_COLORS = [
  { id: "azul", name: "Azul", dot: "bg-primary" },
  { id: "laranja", name: "Laranja", dot: "bg-accent" },
  { id: "verde", name: "Verde", dot: "bg-success" },
  { id: "vermelho", name: "Vermelho", dot: "bg-destructive" },
  { id: "amarelo", name: "Amarelo", dot: "bg-warning" },
  { id: "cinza", name: "Cinza", dot: "bg-muted-foreground" },
] as const;
export type LabelColor = (typeof LABEL_COLORS)[number]["id"];
export function labelDot(color: string) { return LABEL_COLORS.find((c) => c.id === color)?.dot ?? "bg-muted-foreground"; }

export type LabelFolder = { id: string; name: string };
export type Label = { id: string; folder_id: string; name: string; color: string };
export type LabelCode = { id: string; label_id: string; carrier: Carrier; code: string; created_at: string; created_by_email: string | null };

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "pt-BR", { numeric: true });

/** Pastas em ordem alfabética, cada uma com suas etiquetas e a quantidade de códigos. */
export function labelTree(folders: readonly LabelFolder[], labels: readonly Label[], codes: readonly LabelCode[]) {
  const count = new Map<string, number>();
  for (const c of codes) count.set(c.label_id, (count.get(c.label_id) ?? 0) + 1);
  return [...folders].sort(byName).map((f) => ({
    ...f,
    labels: labels.filter((l) => l.folder_id === f.id).sort(byName).map((l) => ({ ...l, count: count.get(l.id) ?? 0 })),
  }));
}

/** Código normalizado pronto para etiquetar, ou a mensagem de erro para mostrar ao usuário. */
export function labelCodeInput(carrier: Carrier, raw: string): { code: string; error: string | null } {
  const code = normalizeCode(raw);
  return { code, error: code ? validateCode(carrier, code) : "Informe o código" };
}

const sheetName = (name: string, used: Set<string>) => {
  const base = name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 28) || "Pasta";
  let out = base;
  for (let i = 2; used.has(out.toLowerCase()); i++) out = `${base} ${i}`;
  used.add(out.toLowerCase());
  return out;
};

/** Uma aba por pasta, com uma linha por código etiquetado; `extra` acrescenta colunas (ex.: dados da CAF). */
export function labelSheets(folders: readonly LabelFolder[], labels: readonly Label[], codes: readonly LabelCode[], extra?: (c: LabelCode) => Record<string, unknown>) {
  const used = new Set<string>();
  return labelTree(folders, labels, codes).map((f) => ({
    name: sheetName(f.name, used),
    rows: f.labels.flatMap((l) => codes.filter((c) => c.label_id === l.id).sort((a, b) => a.code.localeCompare(b.code)).map((c) => ({
      Pasta: f.name, Etiqueta: l.name, Transportadora: CARRIERS.find((x) => x.id === c.carrier)?.name ?? c.carrier, Código: c.code,
      "Etiquetado em": bahiaTime(c.created_at, true), "Etiquetado por": c.created_by_email ?? "", ...(extra?.(c) ?? {}),
    }))),
  }));
}
