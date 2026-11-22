import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { CARRIERS, exportXlsx, fmtDate, normalizeCode, validateCode, type Carrier } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/pnr")({
  head: () => headMeta("PNR — Blink Retornos", "Registro isolado de casos PNR (pago e não recebido)."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  const email = user.email ?? "";
  const qc = useQueryClient();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [code, setCode] = useState("");
  const [notes, setNotes] = useState("");
  const items = useQuery({ queryKey: ["pnr"], queryFn: async () => {
    const { data, error } = await supabase.from("pnr_items").select("*").is("archived_at", null).order("created_at", { ascending: false }).limit(1000);
    if (error) throw error; return data;
  } });
  const add = useMutation({
    mutationFn: async () => {
      const c = normalizeCode(code);
      const err = validateCode(carrier, c);
      if (err) throw new Error(err);
      const { error } = await supabase.from("pnr_items").insert({ code: c, carrier, notes: notes.trim().slice(0, 300) || null, created_by_email: email });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("PNR registrado"); setCode(""); setNotes(""); qc.invalidateQueries({ queryKey: ["pnr"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const archive = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("pnr_items").update({ archived_at: new Date().toISOString() }).eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Arquivado (fica no histórico)"); qc.invalidateQueries({ queryKey: ["pnr"] }); },
  });
  const rows = items.data ?? [];
  return (
    <Shell email={email} title="PNR · Pago e não recebido" subtitle="Área separada. Não entra nos números de Devolução, PUDO nem na folha do SOC. As regras ainda serão definidas.">
      <form onSubmit={(e) => { e.preventDefault(); add.mutate(); }} className="grid gap-2 rounded-md border bg-card p-4 sm:grid-cols-[180px_1fr_1fr_auto]">
        <select value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier)} className="h-10 rounded-md border bg-card px-3 text-sm">
          {CARRIERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código" className="font-mono uppercase" />
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observação" />
        <Button type="submit" disabled={!code.trim() || add.isPending}>Registrar</Button>
      </form>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Registros abertos" value={rows.length} tone="dark" />
        {CARRIERS.map((c) => <Stat key={c.id} label={c.name} value={rows.filter((r) => r.carrier === c.id).length} />)}
      </div>
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => exportXlsx(`pnr-${new Date().toISOString().slice(0, 10)}.xlsx`, [{ name: "PNR", rows: rows.map((r) => ({ Código: r.code, Transportadora: CARRIERS.find((c) => c.id === r.carrier)!.name, Observação: r.notes ?? "", "Registrado em": fmtDate(r.created_at), "Registrado por": r.created_by_email ?? "" })) }])}>Exportar planilha</Button>
      </div>
      <div className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="p-3">Código</th><th className="p-3">Transportadora</th><th className="p-3">Registrado</th><th className="p-3" /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-muted-foreground">Nenhum PNR registrado.</td></tr>}
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3 font-mono">{r.code}{r.notes && <div className="font-sans text-xs text-muted-foreground">{r.notes}</div>}</td>
                <td className="p-3">{CARRIERS.find((c) => c.id === r.carrier)!.name}</td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{fmtDate(r.created_at)}<div>{r.created_by_email}</div></td>
                <td className="p-3 text-right"><Button size="sm" variant="ghost" onClick={() => archive.mutate(r.id)}>Arquivar</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}
