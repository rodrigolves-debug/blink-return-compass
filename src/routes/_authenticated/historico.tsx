import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Shell, headMeta } from "@/components/app/Shell";
import { CARRIERS, PKG_COLS, RESULT_LABEL, STAGES, exportXlsx, fmtDate, normalizeCode, sheetRows, type CheckResult, type PackageRow, type Stage } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/historico")({
  head: () => headMeta("Histórico — Blink Retornos", "Lotes de envio, conferências e linha do tempo de cada pacote."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  const batches = useQuery({ queryKey: ["batches"], queryFn: async () => {
    const { data, error } = await supabase.from("return_batches").select("*").order("created_at", { ascending: false }).limit(300);
    if (error) throw error; return data;
  } });
  const imports = useQuery({ queryKey: ["imports"], queryFn: async () => {
    const { data, error } = await supabase.from("sheet_imports").select("*").order("created_at", { ascending: false }).limit(200);
    if (error) throw error; return data;
  } });

  async function downloadBatch(id: string, kind: string, date: string) {
    const { data, error } = await supabase.from("packages").select(PKG_COLS).eq(kind === "legado" ? "batch_id" : "shipment_id", id);
    if (error) { toast.error("Não foi possível baixar"); return; }
    exportXlsx(`folha-${kind}-${date.slice(0, 10)}.xlsx`, [{ name: "Folha", rows: sheetRows(data as PackageRow[]) }]);
  }
  async function downloadImport(id: string, name: string) {
    const { data, error } = await supabase.from("sheet_import_rows").select("*").eq("import_id", id).order("row_number");
    if (error) { toast.error("Não foi possível baixar"); return; }
    exportXlsx(`conferencia-${name}.xlsx`, [{ name: "Conferência", rows: data.map((r) => ({ Linha: r.row_number, Código: r.code ?? "", "Journey Type": r.journey_type ?? "", Resultado: RESULT_LABEL[r.result as CheckResult] ?? r.result, Detalhe: r.detail ?? "" })) }]);
  }

  return (
    <Shell email={user.email ?? ""} title="Histórico" subtitle="Nada é apagado. Tudo pode ser baixado de novo.">
      <Timeline />
      <section className="rounded-md border bg-card">
        <h2 className="border-b p-4 font-bold">Lotes e folhas</h2>
        <ul>
          {batches.data?.length === 0 && <li className="p-6 text-sm text-muted-foreground">Nenhum lote ainda.</li>}
          {batches.data?.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-t p-4 first:border-t-0">
              <div>
                <div className="font-semibold">{b.label} {b.kind === "legado" && <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">Folha antiga (antes da reestruturação)</span>}</div>
                <div className="font-mono text-xs text-muted-foreground">{CARRIERS.find((c) => c.id === b.carrier)?.name} · {b.package_count} pacotes · {b.created_by_email}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => downloadBatch(b.id, b.kind, b.created_at)}>Baixar</Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-md border bg-card">
        <h2 className="border-b p-4 font-bold">Conferências importadas</h2>
        <ul>
          {imports.data?.length === 0 && <li className="p-6 text-sm text-muted-foreground">Nenhuma conferência ainda.</li>}
          {imports.data?.map((i) => {
            const s = i.summary as Record<string, number>;
            return (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-t p-4 first:border-t-0">
                <div>
                  <div className="font-semibold">{i.file_name}</div>
                  <div className="font-mono text-xs text-muted-foreground">{fmtDate(i.created_at)} · {i.total_rows} linhas · {(Object.keys(RESULT_LABEL) as CheckResult[]).map((k) => `${RESULT_LABEL[k]}: ${s[k] ?? 0}`).join(" · ")}</div>
                </div>
                <Button size="sm" variant="outline" onClick={() => downloadImport(i.id, i.created_at.slice(0, 10))}>Baixar relatório</Button>
              </li>
            );
          })}
        </ul>
      </section>
    </Shell>
  );
}

function Timeline() {
  const [code, setCode] = useState("");
  const [items, setItems] = useState<{ at: string; text: string }[] | null>(null);
  async function search(e: React.FormEvent) {
    e.preventDefault();
    const c = normalizeCode(code);
    const { data: pk } = await supabase.from("packages").select("id").eq("code", c);
    const ids = (pk ?? []).map((p) => p.id);
    if (!ids.length) { setItems([]); return; }
    const { data } = await supabase.from("package_events").select("*").in("package_id", ids).order("created_at");
    setItems((data ?? []).map((ev) => {
      const s = ev.snapshot as { stage?: Stage; category?: string; archived_at?: string | null; created_by_email?: string; sent_by_email?: string };
      const who = ev.action === "insert" ? s.created_by_email : s.sent_by_email ?? s.created_by_email;
      const what = ev.action === "insert" ? `Bipado (${s.category})` : s.archived_at ? "Arquivado" : `Etapa: ${s.stage ? STAGES[s.stage] : "atualizado"}`;
      return { at: ev.created_at, text: `${what}${who ? ` · ${who}` : ""}` };
    }));
  }
  return (
    <section className="rounded-md border bg-card p-4">
      <h2 className="font-bold">Linha do tempo do pacote</h2>
      <form onSubmit={search} className="mt-3 flex gap-2">
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código BR / AWB" className="max-w-xs font-mono uppercase" />
        <Button type="submit" disabled={!code.trim()}>Buscar</Button>
      </form>
      {items && (items.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Nenhum registro.</p> : (
        <ol className="mt-3 space-y-1 border-l-2 pl-4 text-sm">
          {items.map((i, k) => <li key={k}><span className="font-mono text-xs text-muted-foreground">{fmtDate(i.at)}</span> — {i.text}</li>)}
        </ol>
      ))}
    </section>
  );
}
