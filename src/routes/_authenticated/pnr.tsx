import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { SheetImport } from "@/components/app/SheetImport";
import { fetchByCodes, fetchPnrItems } from "@/lib/data";
import { CARRIERS, exportXlsx, fmtDate, normalizeCode, pnrConfirmed, validateCode, type Carrier } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/pnr")({
  head: () => headMeta("PNR — Blink Retornos", "Pacotes PNR importados da planilha, conciliados com envio SOC comprovado."),
  component: Page,
});
function Page() {
  const { user } = Route.useRouteContext();
  const email = user.email ?? "";
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [code, setCode] = useState("");
  const [notes, setNotes] = useState("");
  const [tab, setTab] = useState<"pendente" | "enviado">("pendente");
  const items = useQuery({ queryKey: ["pnr"], queryFn: fetchPnrItems });
  const pkgs = useQuery({ queryKey: ["pnr-confirmations", items.data?.map((r) => r.code)], queryFn: () => fetchByCodes(items.data?.map((r) => r.code) ?? [], true), enabled: Boolean(items.data) });
  const rows = (items.data ?? []).map((r) => ({ ...r, confirmed: pnrConfirmed(r.code, r.carrier, pkgs.data ?? []) }));
  const pending = rows.filter((r) => !r.confirmed);
  const sent = rows.filter((r) => r.confirmed);
  const add = useMutation({
    mutationFn: async () => {
      const c = normalizeCode(code); const error = validateCode(carrier, c);
      if (error) throw new Error(error);
      const { error: savedError } = await supabase.from("pnr_items").insert({ code: c, carrier, notes: notes.trim().slice(0, 300) || null, created_by_email: email });
      if (savedError) throw savedError;
    },
    onSuccess: () => { toast.success("Pacote PNR registrado"); setCode(""); setNotes(""); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const report = (rs: typeof rows) => rs.map((r) => ({ Código: r.code, Transportadora: CARRIERS.find((c) => c.id === r.carrier)?.name ?? r.carrier, Situação: r.confirmed ? "Enviado ao SOC" : "Pendente", Observação: r.notes ?? "", "Importado em": fmtDate(r.created_at), "Importação PNR": r.source_import_id ?? "", Linha: r.source_row ?? "" }));
  const displayed = tab === "pendente" ? pending : sent;
  return <Shell email={email} title="PNR" subtitle="Pacotes importados da planilha PNR, conciliados com o envio ao SOC comprovado">
    <SheetImport kind="pnr" />
    {(items.error || pkgs.error) && <p role="alert" className="text-destructive">Não foi possível carregar a conciliação. <Button variant="outline" onClick={() => { void items.refetch(); void pkgs.refetch(); }}>Tentar novamente</Button></p>}
    <div className="grid grid-cols-3 gap-3">
      <Stat label="Pacotes PNR" value={rows.length} />
      <Stat label="Pendentes" value={pkgs.isFetching ? "…" : pending.length} tone="dark" />
      <Stat label="Enviados ao SOC" value={pkgs.isFetching ? "…" : sent.length} />
    </div>
    <div className="flex flex-wrap gap-2">
      <Button variant={tab === "pendente" ? "secondary" : "outline"} onClick={() => setTab("pendente")}>Pendentes ({pending.length})</Button>
      <Button variant={tab === "enviado" ? "secondary" : "outline"} onClick={() => setTab("enviado")}>Enviados ao SOC ({sent.length})</Button>
      <Button className="sm:ml-auto" variant="outline" disabled={pkgs.isFetching || Boolean(pkgs.error)} onClick={() => exportXlsx("pnr-conciliacao.xlsx", [{ name: "Pendentes", rows: report(pending) }, { name: "Enviados ao SOC", rows: report(sent) }])}>Baixar pendentes e enviados</Button>
    </div>
    <div className="overflow-x-auto border"><table className="w-full min-w-[640px] text-sm"><thead className="bg-muted text-left"><tr><th className="p-3">Código de rastreio</th><th className="p-3">Transportadora</th><th className="p-3">Situação</th><th className="p-3">Importado em</th><th className="p-3">Origem</th></tr></thead><tbody>
      {displayed.map((r) => <tr key={r.id} className="border-t">
        <td className="p-3 font-mono">{r.code}<div className="font-sans text-xs text-muted-foreground">{r.notes}</div></td>
        <td className="p-3">{CARRIERS.find((c) => c.id === r.carrier)?.name}</td>
        <td className="p-3">{r.confirmed ? "Enviado ao SOC" : "Pendente"}</td>
        <td className="p-3 text-xs">{fmtDate(r.created_at)}</td>
        <td className="p-3 text-xs text-muted-foreground">{r.source_import_id ? `Planilha PNR · linha ${r.source_row ?? "—"}` : "Registro manual"}</td>
      </tr>)}
      {!displayed.length && <tr className="border-t"><td colSpan={5} className="p-6 text-center text-muted-foreground">{tab === "pendente" ? "Nenhum pacote pendente." : "Nenhum pacote enviado ao SOC ainda."}</td></tr>}
    </tbody></table></div>
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium text-muted-foreground">Adicionar pacote manualmente</summary>
      <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="mt-3 grid gap-2 sm:grid-cols-[180px_1fr_1fr_auto]">
        <select aria-label="Transportadora do pacote PNR" value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier)} className="h-10 rounded-md border bg-card px-3 text-sm">{CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <Input aria-label="Código PNR" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código" className="font-mono uppercase" />
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observação" />
        <Button type="submit" disabled={!code.trim() || add.isPending}>Registrar</Button>
      </form>
    </details>
  </Shell>;
}
