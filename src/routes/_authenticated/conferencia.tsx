import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { fetchByCodes, updateIds } from "@/lib/data";
import { CARRIERS, RESULT_LABEL, STAGES, checkSheet, exportXlsx, readSheetFile, type Carrier, type CheckResult, type Checked } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/conferencia")({
  head: () => headMeta("Conferência de folha — Blink Retornos", "Importe a folha e confira os códigos com o que foi bipado."),
  component: Page,
});

const GROUPS: CheckResult[] = ["enviado", "na_base", "nao_encontrado", "divergencia"];

function reportSheets(rows: Checked[]) {
  return GROUPS.map((g) => ({
    name: RESULT_LABEL[g],
    rows: rows.filter((r) => r.result === g).map((r) => ({ Linha: r.row, Código: r.code, "Journey Type": r.journey ?? "", Resultado: RESULT_LABEL[r.result], Detalhe: r.detail, Etapa: r.pkg ? STAGES[r.pkg.stage] : "" })),
  }));
}

function Page() {
  const { user } = Route.useRouteContext();
  const email = user.email ?? "";
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState<Carrier | "">("");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Checked[] | null>(null);
  const [open, setOpen] = useState<CheckResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (f.size > 10_000_000) { toast.error("Arquivo maior que 10 MB"); return; }
    setBusy(true);
    try {
      const { lines, error } = await readSheetFile(f);
      if (error) { toast.error(error); return; }
      const pkgs = await fetchByCodes(lines.map((l) => l.code));
      const checked = checkSheet(lines, pkgs, carrier || null);
      setRows(checked); setFileName(f.name); setOpen(null);
      const summary = Object.fromEntries(GROUPS.map((g) => [g, checked.filter((r) => r.result === g).length]));
      const { data: imp, error: e1 } = await supabase.from("sheet_imports")
        .insert({ file_name: f.name.slice(0, 200), carrier: carrier || null, total_rows: checked.length, summary, created_by_email: email }).select().single();
      if (e1) throw e1;
      for (let i = 0; i < checked.length; i += 500) {
        const { error: e2 } = await supabase.from("sheet_import_rows").insert(checked.slice(i, i + 500).map((r) => ({
          import_id: imp.id, row_number: r.row, code: r.code || null, journey_type: r.journey, result: r.result, detail: r.detail,
          package_id: r.pkg?.id ?? null, raw: JSON.parse(JSON.stringify(r.raw)),
        })));
        if (e2) throw e2;
      }
      toast.success(`Conferência salva: ${checked.length} linhas`);
      qc.invalidateQueries({ queryKey: ["imports"] });
    } catch (e) {
      toast.error(`Não foi possível conferir: ${(e as Error).message}`);
    } finally { setBusy(false); }
  }

  const markSent = useMutation({
    mutationFn: async (ids: string[]) => updateIds(ids, { stage: "enviado_soc", sent_at: new Date().toISOString(), sent_by_email: email }),
    onSuccess: (_, ids) => {
      toast.success(`${ids.length} pacotes marcados como enviados ao SOC`);
      setRows((rs) => rs && rs.map((r) => r.pkg && ids.includes(r.pkg.id) ? { ...r, result: "enviado", detail: "Marcado como enviado nesta conferência" } : r));
      qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const atBase = rows?.filter((r) => r.result === "na_base" && r.pkg) ?? [];
  return (
    <Shell email={email} title="Conferência de folha" subtitle="Envie a folha (XLSX ou CSV). O app compara com o que foi bipado e não muda nada sozinho.">
      <section className="flex flex-wrap items-end gap-3 rounded-md border bg-card p-4 sm:p-6">
        <label className="text-sm">
          <div className="mb-1 font-medium">Transportadora da folha</div>
          <select value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier | "")} className="h-10 rounded-md border bg-card px-3">
            <option value="">Qualquer / mista</option>
            {CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="text-sm">
          <div className="mb-1 font-medium">Arquivo</div>
          <input type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }}
            className="block text-sm file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-4 file:py-2 file:font-semibold file:text-primary-foreground" />
        </label>
        {busy && <span className="text-sm text-muted-foreground">Conferindo…</span>}
      </section>

      {rows && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm"><b>{fileName}</b> · {rows.length} linhas lidas, nenhuma descartada</div>
            <Button variant="outline" onClick={() => exportXlsx(`conferencia-${new Date().toISOString().slice(0, 10)}.xlsx`, reportSheets(rows))}>Baixar relatório</Button>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {GROUPS.map((g) => (
              <button key={g} onClick={() => setOpen(open === g ? null : g)} className={`text-left ${open === g ? "ring-2 ring-accent rounded-md" : ""}`}>
                <Stat label={RESULT_LABEL[g]} value={rows.filter((r) => r.result === g).length} tone={g === "divergencia" ? "accent" : g === "enviado" ? "dark" : undefined} />
              </button>
            ))}
          </div>
          {open && (
            <div className="overflow-x-auto rounded-md border bg-card">
              {open === "na_base" && atBase.length > 0 && (
                <div className="flex items-center justify-between border-b p-3 text-sm">
                  <span>Esses pacotes estão na folha, mas ainda constam na base.</span>
                  <Button size="sm" onClick={() => markSent.mutate(atBase.map((r) => r.pkg!.id))}>Marcar {atBase.length} como enviados</Button>
                </div>
              )}
              <table className="w-full min-w-[600px] text-sm">
                <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Linha</th><th className="p-3">Código</th><th className="p-3">Journey Type</th><th className="p-3">Detalhe</th></tr></thead>
                <tbody>
                  {rows.filter((r) => r.result === open).map((r) => (
                    <tr key={r.row} className="border-t"><td className="p-3 font-mono">{r.row}</td><td className="p-3 font-mono">{r.code || "—"}</td><td className="p-3">{r.journey ?? "—"}</td><td className="p-3 text-muted-foreground">{r.detail}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </Shell>
  );
}
