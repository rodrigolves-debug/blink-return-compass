import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { matchSheetCodes, sheetSelection } from "@/lib/sheet-selection";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { OutsideBadge } from "@/components/app/ScanSignal";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { CAT_DOT, Shell, headMeta } from "@/components/app/Shell";
import { fetchPackages, returnToCarrier } from "@/lib/data";
import { fetchCafLinks } from "@/lib/caf.data";
import { cafColumnsFor } from "@/lib/caf";
import { CARRIERS, CATEGORIES, finalReturnName, generateSheet, fmtDate, journeyType, type Carrier } from "@/lib/returns";

export const Route = createFileRoute("/_authenticated/envio")({
  head: () => headMeta("Folha e devolução final — Blink Retornos", "Prepare a folha dos pacotes na base e registre a devolução final à transportadora."),
  component: Page,
});

function Page() {
  const { user } = Route.useRouteContext();
  const email = user.email ?? "";
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [explicit, setExplicit] = useState(false);
  const [scan, setScan] = useState("");
  const [batch, setBatch] = useState("");
  const [feedback, setFeedback] = useState("");
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const scanRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState(false);
  const [returning, setReturning] = useState(false);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const qc = useQueryClient();
  const pkgs = useQuery({ queryKey: ["envio", carrier], queryFn: () => fetchPackages({ carrier }) });
  const base = (pkgs.data ?? []).filter((r) => r.stage === "na_base");
  const chosen = sheetSelection(base, sel, explicit);
  const name = CARRIERS.find((c) => c.id === carrier)?.name ?? carrier;

  const send = useMutation({
    mutationFn: async () => {
      if (!chosen.length) throw new Error("Nenhum pacote na base");
      const file = `folha-soc-${carrier}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      if (carrier !== "total_express") return { n: generateSheet(chosen, undefined, file), missing: 0 };
      const links = await fetchCafLinks(chosen.map((p) => p.code));
      const n = generateSheet(chosen, undefined, file, (p) => cafColumnsFor(p.code, links, p.caf, p.received_at));
      return { n, missing: chosen.filter((p) => !links.has(p.code)).length };
    },
    onSuccess: ({ n, missing }) => {
      toast.success(`Folha gerada: ${n} pacotes continuam na base`);
      if (missing) toast.warning(`${missing} AWB${missing > 1 ? "s" : ""} sem dados CAF — marcadas como "Sem dados CAF" na folha.`);
      setConfirm(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const picked = base.filter((r) => sel.has(r.id));
  const final = finalReturnName(carrier);
  /** Devolução final explícita: só Total Express e iMile, só os pacotes marcados, nunca ao gerar a folha. */
  const giveBack = useMutation({
    mutationFn: () => returnToCarrier(carrier, picked.map((r) => r.id), reference, notes),
    onSuccess: ({ count, skipped }) => {
      toast.success(`${count} ${count === 1 ? "pacote marcado" : "pacotes marcados"} como ${final.replace("Devolvido", "devolvido")}.`);
      if (skipped) toast.warning(`${skipped} não ${skipped === 1 ? "estava" : "estavam"} mais na base e não ${skipped === 1 ? "foi alterado" : "foram alterados"}.`);
      setReturning(false); setSel(new Set()); setExplicit(true); setReference(""); setNotes("");
      void qc.invalidateQueries();
    },
    onError: (e: Error) => toast.error(`Devolução não registrada: ${e.message}`),
  });
  const allPicked = base.length > 0 && picked.length === base.length;

  const toggle = (id: string) => { setExplicit(true); setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; }); };
  const selectCodes = (text: string, individual: boolean) => {
    const result = matchSheetCodes(text, pkgs.data ?? [], carrier);
    if (!result.codes.length) { setFeedback("Digite ou cole pelo menos um BR/AWB."); return; }
    if (result.over) { setFeedback("Use no máximo 5.000 códigos por lote. Nenhuma seleção foi alterada."); return; }
    setExplicit(true);
    const added = result.ids.filter((id) => !sel.has(id)).length;
    setSel((current) => new Set([...current, ...result.ids]));
    setUnavailable(result.unavailable);
    setFeedback(`${result.codes.length} código(s): ${added} adicionado(s), ${result.ids.length - added} já selecionado(s), ${result.unavailable.length} não disponível(is) na base para ${name}.`);
    if (individual) { setScan(""); scanRef.current?.focus(); }
  };
  const byCat = CATEGORIES.map((c) => ({ ...c, n: chosen.filter((r) => r.category === c.id).length }));

  return (
    <Shell email={email} title="Folha e devolução final" subtitle="Gerar a folha só baixa a planilha. A saída da base é registrada à parte, por confirmação.">
      <div className="flex flex-wrap gap-1 rounded-md border bg-card p-1">
        {CARRIERS.map((c) => (
          <Button variant="ghost" key={c.id} onClick={() => { setCarrier(c.id); setSel(new Set()); setExplicit(false); setScan(""); setBatch(""); setFeedback(""); setUnavailable([]); }}
            className={`flex-1 rounded px-4 py-2 text-sm font-semibold ${carrier === c.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{c.name}</Button>
        ))}
      </div>
      <section aria-label="Selecionar pacotes para a folha" className="space-y-3 rounded-md border bg-card p-4">
        <div><h2 className="font-semibold">Bipar ou colar BRs/AWBs</h2><p className="text-sm text-muted-foreground">Seleciona apenas os pacotes disponíveis na base para {name}. Não cadastra pacotes nem confirma devolução.</p></div>
        <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => { e.preventDefault(); selectCodes(scan, true); }}>
          <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">Bipar BR/AWB
            <Input ref={scanRef} value={scan} onChange={(e) => setScan(e.target.value)} placeholder="Bipe ou digite e pressione Enter" autoComplete="off" /></label>
          <Button type="submit" disabled={!scan.trim() || !pkgs.data || pkgs.isFetching}>Adicionar à folha</Button>
        </form>
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); selectCodes(batch, false); }}>
          <label className="block space-y-1 text-sm font-medium">BRs/AWBs em lote
            <Textarea value={batch} onChange={(e) => setBatch(e.target.value)} placeholder="Cole os códigos por linha, espaço, vírgula ou ponto e vírgula" rows={4} /></label>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={!batch.trim() || !pkgs.data || pkgs.isFetching}>Selecionar disponíveis</Button>
            <Button type="button" variant="outline" onClick={() => { setSel(new Set()); setExplicit(true); setFeedback(""); setUnavailable([]); }}>Limpar seleção</Button>
            <span className="text-sm text-muted-foreground">{explicit ? `${picked.length} selecionado(s) de ${base.length} na base` : `Sem seleção específica: folha com todos os ${base.length} na base`}</span>
          </div>
        </form>
        {feedback && <p role="status" className="rounded-md bg-muted p-3 text-sm">{feedback}</p>}
        {unavailable.length > 0 && <details className="text-sm"><summary className="cursor-pointer font-medium">Códigos não disponíveis ({unavailable.length})</summary><p className="mt-2 max-h-40 overflow-y-auto break-all font-mono">{unavailable.join(", ")}</p><p className="mt-1 text-muted-foreground">Não encontrados nesta lista ou não estão mais na base. Nenhum foi cadastrado.</p></details>}
        {pkgs.isError && <p role="alert" className="text-sm text-destructive">Não foi possível carregar os pacotes. <Button variant="outline" size="sm" onClick={() => void pkgs.refetch()}>Tentar novamente</Button></p>}
      </section>
      <div className="flex flex-wrap items-center gap-3 rounded-md border bg-card p-4">
        {byCat.map((c) => <span key={c.id} className="inline-flex items-center gap-1.5 text-sm"><span className={`h-2 w-2 rounded-full ${CAT_DOT[c.id]}`} />{journeyType(c.id)}: <b className="font-mono">{c.n}</b></span>)}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button variant="outline" disabled={!chosen.length || send.isPending} onClick={() => setConfirm(true)}>Gerar folha ({chosen.length})</Button>
          {carrier !== "shopee" && <Button disabled={!picked.length || giveBack.isPending} onClick={() => setReturning(true)}>Marcar como {final.replace("Devolvido", "devolvido")} ({picked.length})</Button>}
        </div>
      </div>
      <p className="rounded-md border bg-card p-3 text-sm text-muted-foreground">
        {carrier === "shopee"
          ? "Shopee: a devolução final é o envio ao SOC (Simões Filho). Ela só é confirmada em Conferência, importando a folha SOC — gerar a folha não baixa nenhum pacote."
          : `${name}: marque os pacotes que já foram entregues de volta à ${name} e clique em "Marcar como ${final.replace("Devolvido", "devolvido")}". Eles saem da lista da base e continuam no histórico e nas pesquisas. Gerar a folha não marca nada.`}
      </p>
      <div className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full min-w-[600px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase text-muted-foreground"><tr><th className="w-10 p-3"><Checkbox aria-label="Selecionar todos os pacotes na base" checked={allPicked} disabled={!base.length} onCheckedChange={(v) => { setExplicit(true); setSel(v === true ? new Set(base.map((r) => r.id)) : new Set()); }} /></th><th className="p-3">Código</th><th className="p-3">Journey Type</th><th className="p-3">Recebido na base</th></tr></thead>
          <tbody>
            {!pkgs.isLoading && base.length === 0 && <tr><td colSpan={4} className="p-10 text-center text-muted-foreground">Nenhum pacote na base para {name}.</td></tr>}
            {base.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3"><Checkbox aria-label={`Selecionar ${r.code}`} checked={sel.has(r.id)} onCheckedChange={() => toggle(r.id)} /></td>
                <td className="p-3 font-mono">{r.code} {r.in_trip === false && <OutsideBadge />}</td>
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
            <AlertDialogTitle>Baixar folha preparada?</AlertDialogTitle>
            <AlertDialogDescription>
              {chosen.length} pacotes da {name} continuarão na base. Nenhum envio será confirmado e nenhuma data de envio será registrada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => send.mutate()}>Baixar folha</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={returning} onOpenChange={(v) => { if (!giveBack.isPending) setReturning(v); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar: {final}</DialogTitle>
            <DialogDescription>
              {picked.length} {picked.length === 1 ? "pacote sai" : "pacotes saem"} da base agora, com a data, a hora e o seu e-mail ({email}). Depois de confirmado, o registro fica no histórico e não pode ser desfeito por aqui.
            </DialogDescription>
          </DialogHeader>
          <form id="final-return" className="space-y-3" onSubmit={(e) => { e.preventDefault(); giveBack.mutate(); }}>
            <label className="block space-y-1.5 text-sm font-medium">Nº da folha, manifesto ou comprovante (opcional)
              <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} placeholder="Ex.: Manifesto 4521" autoComplete="off" /></label>
            <label className="block space-y-1.5 text-sm font-medium">Observação (opcional)
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Ex.: entregue ao motorista da transportadora" autoComplete="off" /></label>
          </form>
          <DialogFooter>
            <Button variant="outline" disabled={giveBack.isPending} onClick={() => setReturning(false)}>Cancelar</Button>
            <Button type="submit" form="final-return" disabled={!picked.length || giveBack.isPending}>{giveBack.isPending ? "Registrando…" : `Confirmar ${picked.length} ${picked.length === 1 ? "pacote" : "pacotes"}`}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
