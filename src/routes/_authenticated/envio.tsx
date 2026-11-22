import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CAT_DOT, Shell, headMeta } from "@/components/app/Shell";
import { fetchPackages, updateIds } from "@/lib/data";
import { CARRIERS, CATEGORIES, exportXlsx, fmtDate, journeyType, sheetRows, type Carrier } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/envio")({
  head: () => headMeta("Envio ao SOC — Blink Retornos", "Gere a folha e registre o envio dos pacotes para Simões Filho."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  const email = user.email ?? "";
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState(false);
  const pkgs = useQuery({ queryKey: ["envio", carrier], queryFn: () => fetchPackages({ carrier }) });
  const base = (pkgs.data ?? []).filter((r) => r.stage === "na_base");
  const chosen = sel.size ? base.filter((r) => sel.has(r.id)) : base;
  const name = CARRIERS.find((c) => c.id === carrier)!.name;

  const send = useMutation({
    mutationFn: async () => {
      if (!chosen.length) throw new Error("Nenhum pacote na base");
      const now = new Date().toISOString();
      const { data: b, error } = await supabase.from("return_batches")
        .insert({ carrier, kind: "envio_soc", label: `Envio SOC · ${name} ${fmtDate(now)}`, package_count: chosen.length, created_by_email: email })
        .select().single();
      if (error) throw error;
      await updateIds(chosen.map((r) => r.id), { stage: "enviado_soc", sent_at: now, sent_by_email: email, shipment_id: b.id });
      exportXlsx(`folha-soc-${carrier}-${now.slice(0, 10)}.xlsx`, [{ name: "Folha SOC", rows: sheetRows(chosen) }]);
      return chosen.length;
    },
    onSuccess: (n) => { toast.success(`${n} pacotes enviados ao SOC`); setSel(new Set()); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const byCat = CATEGORIES.map((c) => ({ ...c, n: chosen.filter((r) => r.category === c.id).length }));

  return (
    <Shell email={email} title="Envio ao SOC (Simões Filho)" subtitle="Escolha os pacotes que estão na base. A folha junta Forward, Return, DUPLICADA e AVARIAS.">
      <div className="flex flex-wrap gap-1 rounded-md border bg-card p-1">
        {CARRIERS.map((c) => (
          <button key={c.id} onClick={() => { setCarrier(c.id); setSel(new Set()); }}
            className={`flex-1 rounded px-4 py-2 text-sm font-semibold ${carrier === c.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{c.name}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-4">
        {byCat.map((c) => <span key={c.id} className="inline-flex items-center gap-1.5 text-sm"><span className={`h-2 w-2 rounded-full ${CAT_DOT[c.id]}`} />{journeyType(c.id)}: <b className="font-mono">{c.n}</b></span>)}
        <Button className="ml-auto" disabled={!chosen.length || send.isPending} onClick={() => setConfirm(true)}>
          Gerar folha e registrar envio ({chosen.length})
        </Button>
      </div>
      <div className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="w-10 p-3" /><th className="p-3">Código</th><th className="p-3">Journey Type</th><th className="p-3">Recebido na base</th></tr></thead>
          <tbody>
            {!pkgs.isLoading && base.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-muted-foreground">Nenhum pacote na base para {name}.</td></tr>}
            {base.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3"><Checkbox checked={sel.has(r.id)} onCheckedChange={() => toggle(r.id)} /></td>
                <td className="p-3 font-mono">{r.code}</td>
                <td className="p-3"><span className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${CAT_DOT[r.category]}`} />{journeyType(r.category)}</span></td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{fmtDate(r.received_at ?? r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Registrar envio ao SOC?</AlertDialogTitle>
            <AlertDialogDescription>
              {chosen.length} pacotes da {name} ({byCat.filter((c) => c.n).map((c) => `${c.n} ${journeyType(c.id)}`).join(", ")}) vão para "Enviado ao SOC" em nome de {email}. A folha será baixada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => send.mutate()}>Confirmar envio</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Shell>
  );
}
