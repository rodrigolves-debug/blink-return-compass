import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { IMPORT_LABELS } from "@/components/app/SheetImport";
import { bahiaTime, carrierName } from "@/lib/receiving";
import { packageEventEmail } from "@/lib/audit";
import { BatchSearch } from "@/components/app/BatchSearch";
import { Shell, headMeta } from "@/components/app/Shell";
import { CARRIERS, PKG_COLS, RESULT_LABEL, STAGES, exportXlsx, fmtDate, normalizeCode, sheetRows, stageLabel, type Carrier, type CheckResult, type PackageRow, type Stage } from "@/lib/returns";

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
    const { data, error } = await supabase.from("sheet_imports").select("id,file_name,carrier,total_rows,summary,created_at,created_by_email,kind,confirmed_at").order("created_at", { ascending: false }).limit(200);
    if (error) throw error; return data;
  } });

  async function downloadBatch(id: string, kind: string, date: string) {
    const { data, error } = await supabase.from("packages").select(PKG_COLS).eq(kind === "legado" ? "batch_id" : "shipment_id", id);
    if (error) { toast.error("Não foi possível baixar"); return; }
    exportXlsx(`folha-${kind}-${date.slice(0, 10)}.xlsx`, [{ name: "Folha", rows: sheetRows(data as unknown as PackageRow[]) }]);
  }
  async function downloadImport(id: string, name: string) {
    const all = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase.from("sheet_import_rows").select("*").eq("import_id", id).order("row_number").range(from, from + 999);
      if (error) { toast.error("Não foi possível baixar"); return; }
      all.push(...data);
      if (data.length < 1000) break;
    }
    exportXlsx(`conferencia-${name}.xlsx`, [{ name: "Conferência", rows: all.map((r) => ({ Linha: r.row_number, Código: r.code ?? "", "Journey Type": r.journey_type ?? "", Resultado: IMPORT_LABELS[r.result] ?? r.result, Detalhe: r.detail ?? "", "Linha original": JSON.stringify(r.raw) })) }]);
  }
  async function downloadOriginal(id: string, name: string) {
    const { data, error } = await supabase.from("sheet_imports").select("original_base64").eq("id", id).single();
    if (error || !data.original_base64) { toast.error("Arquivo original indisponível para esta importação antiga"); return; }
    const binary = atob(data.original_base64);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes]));
    const link = document.createElement("a"); link.href = url; link.download = name; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <Shell email={user.email ?? ""} title="Histórico" subtitle="Nada é apagado. Tudo pode ser baixado de novo.">
      <BatchSearch />
      <Timeline />
      <section className="rounded-md border bg-card">
        <h2 className="border-b p-4 font-bold">Lotes e folhas</h2>
        <ul>
          {batches.data?.length === 0 && <li className="p-6 text-sm text-muted-foreground">Nenhum lote ainda.</li>}
          {batches.data?.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-t p-4 first:border-t-0">
              <div>
                <div className="font-semibold">{b.label} {b.kind === "envio_soc" && <span className="text-xs text-muted-foreground">· Registro anterior sem comprovação por importação</span>} {b.kind === "devolucao_transportadora" && <span className="ml-2 rounded-sm bg-primary px-1.5 py-0.5 text-xs text-primary-foreground">Devolução final à transportadora</span>} {b.kind === "legado" && <span className="ml-2 rounded-sm bg-accent px-1.5 py-0.5 text-xs text-accent-foreground">Folha antiga (antes da reestruturação)</span>}</div>
                <div className="font-mono text-xs text-muted-foreground">{CARRIERS.find((c) => c.id === b.carrier)?.name} · {b.package_count} pacotes · {fmtDate(b.created_at)} · {b.created_by_email ?? "E-mail não registrado"}{b.reference ? ` · Folha/comprovante: ${b.reference}` : ""}{b.notes ? ` · ${b.notes}` : ""}</div>
              </div>
              <Button size="sm" variant="outline" onClick={() => downloadBatch(b.id, b.kind, b.created_at)}>Baixar</Button>
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-md border bg-card">
        <h2 className="border-b p-4 font-bold">Folhas importadas</h2>
        <ul>
          {imports.data?.length === 0 && <li className="p-6 text-sm text-muted-foreground">Nenhuma conferência ainda.</li>}
          {imports.data?.map((i) => {
            const s = i.summary as Record<string, number>;
            return (
              <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 border-t p-4 first:border-t-0">
                <div>
                  <div className="font-semibold">{i.file_name} · {i.kind === "soc" ? "SOC confirmado" : i.kind === "pnr" ? "PNR (arquivo histórico)" : "Conferência antiga (sem confirmação)"}</div>
                  <div className="font-mono text-xs text-muted-foreground">{fmtDate(i.created_at)} · {i.total_rows} linhas · {i.created_by_email ?? "E-mail não registrado"} · {Object.entries(s).map(([k, n]) => `${IMPORT_LABELS[k] ?? k}: ${n}`).join(" · ")}</div>
                </div>
                <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => downloadOriginal(i.id, i.file_name)}>Arquivo original</Button><Button size="sm" variant="outline" onClick={() => downloadImport(i.id, i.created_at.slice(0, 10))}>Baixar relatório</Button></div>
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
    const { data: scans } = await supabase.from("receiving_scans").select("scanned_at,city,carrier,scanned_by_email,archived_at,archive_reason,in_trip").eq("code", c).order("scanned_at");
    const data = ids.length ? (await supabase.from("package_events").select("*").in("package_id", ids).order("created_at")).data : [];
    const events = (data ?? []).map((ev) => {
      const s = ev.snapshot as { stage?: Stage; carrier?: Carrier; in_trip?: boolean | null; category?: string; archived_at?: string | null; created_by_email?: string; sent_by_email?: string };
      const who = packageEventEmail({ action: ev.action, actor_email: ev.actor_email, snapshot: s });
      const what = ev.action === "insert" ? `Bipado (${s.category})${s.in_trip === false ? " · FORA DA VIAGEM" : ""}` : s.archived_at ? "Arquivado" : `Etapa: ${s.stage ? (s.carrier ? stageLabel(s.stage, s.carrier) : STAGES[s.stage]) : "atualizado"}`;
      return { at: ev.created_at, text: `${what}${who ? ` · ${who}` : ""}` };
    });
    for (const scan of scans ?? []) {
      events.push({ at: scan.scanned_at, text: `Recebimento · ${carrierName(scan.carrier)} · ${scan.city} · ${bahiaTime(scan.scanned_at)} · ${scan.scanned_by_email}${scan.in_trip === false ? " · FORA DA VIAGEM" : ""}` });
      if (scan.archived_at) events.push({ at: scan.archived_at, text: `Recebimento arquivado · ${scan.archive_reason ?? ""}` });
    }
    setItems(events.sort((a, b) => a.at.localeCompare(b.at)));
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
