import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchPackages, updateIds } from "@/lib/data";
import { useReceivingSound } from "@/hooks/use-receiving-sound";
import type { ScanSignal } from "@/lib/scan-signal";
import { OutsideBadge, SignalLight, SoundToggle, type SignalNotice } from "./ScanSignal";
import {
  CARRIERS, CATEGORIES, exportXlsx, finalReturnName, fmtDate, fullRows, leftBase, normalizeCode, stageLabel, validateCode,
  type Carrier, type Category, type PackageRow, type Stage,
} from "@/lib/returns";
import { CAT_DOT, Stat } from "./Shell";
import { CafAwbCard } from "./CafReceiving";

export function ModulePage({ module, categories, email }: { module: string; categories: Category[]; email: string }) {
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const pkgs = useQuery({ queryKey: ["pkgs", module, carrier], queryFn: () => fetchPackages({ carrier, categories }) });
  const rows = pkgs.data ?? [];
  const cats = CATEGORIES.filter((c) => categories.includes(c.id));
  const base = rows.filter((r) => r.stage === "na_base");
  const today = new Date().toDateString();

  return (
    <>
      <div className="flex flex-wrap gap-1 rounded-md border bg-card p-1">
        {CARRIERS.map((c) => (
          <button key={c.id} onClick={() => setCarrier(c.id)}
            className={`flex-1 rounded px-4 py-2 text-sm font-semibold ${carrier === c.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>
            {c.name}
          </button>
        ))}
      </div>
      <Scanner key={carrier + module} carrier={carrier} cats={cats.map((c) => c.id)} email={email} existing={rows} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {cats.map((c) => <Stat key={c.id} label={`${c.name} na base`} value={base.filter((r) => r.category === c.id).length} />)}
        <Stat label="Recebidos hoje" value={rows.filter((r) => r.received_at && new Date(r.received_at).toDateString() === today).length} tone="dark" />
        <Stat label={carrier === "shopee" ? "Enviados ao SOC" : finalReturnName(carrier)} value={rows.filter((r) => leftBase(r.stage)).length} />
      </div>
      <Lists rows={rows} loading={pkgs.isLoading} carrier={carrier} file={`${module}-${carrier}`} />
    </>
  );
}

function Scanner({ carrier, cats, email, existing }: { carrier: Carrier; cats: Category[]; email: string; existing: PackageRow[] }) {
  const qc = useQueryClient();
  const meta = CARRIERS.find((c) => c.id === carrier) ?? CARRIERS[0] ?? { name: carrier, codeLabel: "Código", hint: "Código" };
  const [category, setCategory] = useState<Category>(cats[0] ?? "devolucao");
  const [code, setCode] = useState("");
  const [district, setDistrict] = useState("");
  const [weight, setWeight] = useState("");
  const [notes, setNotes] = useState("");
  const [caf, setCaf] = useState("");
  const isTotal = carrier === "total_express";
  const [last, setLast] = useState<{ code: string; cat: Category; at: number; outside: boolean }[]>([]);
  const [notice, setNotice] = useState<SignalNotice | null>(null);
  const sound = useReceivingSound();
  /** Som e luz saem juntos, só depois da resposta do banco ou de um erro conhecido. */
  const signal = (kind: ScanSignal, message: string) => { sound.play(kind); setNotice({ signal: kind, message, at: Date.now() }); };
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, [category]);

  const add = useMutation({
    mutationFn: async (c: string) => {
      const w = weight ? Number(weight.replace(",", ".")) : null;
      const { data, error } = await supabase.from("packages").insert({
        code: c, carrier, category, stage: "na_base", received_at: new Date().toISOString(), received_by_email: email,
        district: district.trim().slice(0, 80) || null, weight_kg: w !== null && Number.isFinite(w) ? w : null,
        notes: notes.trim().slice(0, 300) || null, created_by_email: email,
        caf: isTotal ? caf.trim().slice(0, 40) || null : null,
      }).select("in_trip").single();
      if (error) throw error;
      return data.in_trip === false;
    },
    onSuccess: (outside, c) => {
      setLast((l) => [{ code: c, cat: category, at: Date.now(), outside }, ...l].slice(0, 6));
      setCode(""); setNotes(""); setCaf("");
      if (outside) signal("outside", `${c} NÃO ESTÁ NA VIAGEM: não consta em nenhuma CAF carregada. Foi registrado na base e marcado como fora da viagem.`);
      else signal("ok", `${c} recebido na base.`);
      qc.invalidateQueries();
    },
    onError: (e: { code?: string; message?: string }, c) =>
      e.code === "23505" ? signal("duplicate", `${c} já foi bipado nesta categoria. Nenhum novo registro.`) : signal("error", `${c} não foi salvo: ${e.message ?? "erro"}. Tente de novo.`),
    onSettled: () => ref.current?.focus(),
  });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const c = normalizeCode(code);
    const err = validateCode(carrier, c);
    void sound.activate();
    if (err) { signal("error", `${c || "Código"}: ${err}.`); return; }
    const other = existing.find((p) => p.code === c && p.category !== category);
    if (other) toast.warning(`Atenção: ${c} já está em ${CATEGORIES.find((x) => x.id === other.category)?.name ?? other.category}`);
    add.mutate(c);
  }

  return (
    <section className="grid gap-6 rounded-md border bg-card p-4 sm:p-6 lg:grid-cols-[1fr_260px]">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Registrar recebimento na base · {meta.name}</h2>
          <SoundToggle sound={sound} />
        </div>
        {cats.length > 1 && (
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {CATEGORIES.filter((c) => cats.includes(c.id)).map((c) => (
              <button key={c.id} type="button" onClick={() => setCategory(c.id)}
                className={`rounded-md border-2 p-3 text-left ${category === c.id ? "border-foreground bg-secondary" : "border-transparent bg-muted hover:bg-secondary"}`}>
                <div className="flex items-center gap-2 font-semibold"><span className={`h-2.5 w-2.5 rounded-full ${CAT_DOT[c.id]}`} />{c.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">{c.desc}</div>
              </button>
            ))}
          </div>
        )}
        <form onSubmit={submit} onPointerDown={() => void sound.activate()} onKeyDown={() => void sound.activate()} className="mt-4 space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 rounded-sm bg-primary px-1.5 py-0.5 font-mono text-[11px] font-semibold text-primary-foreground">{meta.codeLabel}</span>
              <Input ref={ref} value={code} onChange={(e) => setCode(e.target.value)} placeholder={meta.hint}
                className="h-14 pl-16 font-mono text-base uppercase tracking-wider sm:text-lg" autoComplete="off" spellCheck={false} />
            </div>
            <Button type="submit" className="h-14 px-4 sm:px-8" disabled={add.isPending || !code.trim()}>Salvar</Button>
          </div>
          <div className={`grid gap-2 ${isTotal ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
            {isTotal && <Input aria-label="CAF" value={caf} onChange={(e) => setCaf(e.target.value)} placeholder="CAF (ex.: 24512741)" inputMode="numeric" className="font-mono" />}
            <Input value={district} onChange={(e) => setDistrict(e.target.value)} placeholder="Cidade (opcional, fica fixa)" />
            <Input value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="Peso kg (opcional)" inputMode="decimal" />
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Observação" />
          </div>
        </form>
        <div className="mt-3" aria-live="polite"><SignalLight notice={notice} saving={add.isPending} /></div>
        {isTotal && last[0] && <div className="mt-3"><CafAwbCard awb={last[0].code} /></div>}
      </div>
      <aside className="rounded-md bg-muted p-4">
        <div className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">Últimos recebidos</div>
        <ul className="mt-3 space-y-1.5">
          {last.length === 0 && <li className="text-sm text-muted-foreground">Nada ainda neste turno.</li>}
          {last.map((l) => (
            <li key={l.at} className="animate-flash flex items-center gap-2 font-mono text-sm"><span className={`h-2 w-2 shrink-0 rounded-full ${CAT_DOT[l.cat]}`} /><span className="min-w-0 truncate">{l.code}</span>{l.outside && <OutsideBadge />}</li>
          ))}
        </ul>
      </aside>
    </section>
  );
}

function Lists({ rows, loading, carrier, file }: { rows: PackageRow[]; loading: boolean; carrier: Carrier; file: string }) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Stage>("na_base");
  const [q, setQ] = useState("");
  const legacy = rows.filter((r) => r.stage === "conferencia_legado");
  const shown = useMemo(() => {
    const s = normalizeCode(q);
    return rows.filter((r) => r.stage === tab && (!s || r.code.includes(s)));
  }, [rows, tab, q]);

  const act = useMutation({
    mutationFn: async ({ id }: { id: string; kind: "arquivar" }) => updateIds([id], { archived_at: new Date().toISOString() }),
    onSuccess: () => { toast.success("Registrado (fica no histórico)"); qc.invalidateQueries(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const sentSoc = rows.some((r) => r.stage === "enviado_soc");
  const tabs: Stage[] = ["na_base", ...(carrier === "shopee" || sentSoc ? (["enviado_soc"] as Stage[]) : []), ...(carrier !== "shopee" ? (["devolvido_transportadora"] as Stage[]) : []), ...(legacy.length ? (["conferencia_legado"] as Stage[]) : [])];
  return (
    <section className="space-y-3">
      {legacy.length > 0 && (
        <div className="rounded-md border-2 border-accent bg-accent/10 p-4 text-sm">
          <b>{legacy.length} registros antigos aguardam conferência.</b> Eles foram gerados antes da separação das etapas. Permanecem em conferência; não são baixados como envio ao SOC.
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 border-b">
          {tabs.map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === t ? "border-accent" : "border-transparent text-muted-foreground"}`}>
              {stageLabel(t, carrier)} <span className="font-mono text-xs">({rows.filter((r) => r.stage === t).length})</span>
            </button>
          ))}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar código…" className="w-48 font-mono" />
        <Button variant="outline" className="ml-auto" onClick={() => exportXlsx(`${file}-${new Date().toISOString().slice(0, 10)}.xlsx`, [
          { name: "Na base", rows: fullRows(rows.filter((r) => r.stage === "na_base")) },
          { name: "Enviados ao SOC", rows: fullRows(rows.filter((r) => r.stage === "enviado_soc")) },
          { name: "Devolvidos à transportadora", rows: fullRows(rows.filter((r) => r.stage === "devolvido_transportadora")) },
          { name: "Em conferência", rows: fullRows(legacy) },
        ])}>Exportar planilha</Button>
      </div>
      <div className="overflow-x-auto rounded-md border bg-card">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr><th className="p-3">Código</th><th className="p-3">Categoria</th><th className="p-3">Recebido</th><th className="p-3">Devolução final</th><th className="p-3 text-right">Ações</th></tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Carregando…</td></tr>}
            {!loading && shown.length === 0 && <tr><td colSpan={5} className="p-10 text-center text-muted-foreground">Nenhum pacote aqui.</td></tr>}
            {shown.slice(0, 500).map((r) => (
              <tr key={r.id} className="border-t">
                <td className="p-3 font-mono font-medium">{r.code} {r.in_trip === false && <OutsideBadge />}{r.notes && <div className="font-sans text-xs text-muted-foreground">{r.notes}</div>}</td>
                <td className="p-3"><span className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${CAT_DOT[r.category]}`} />{CATEGORIES.find((c) => c.id === r.category)?.name ?? r.category}</span></td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{r.received_at ? fmtDate(r.received_at) : `bipado ${fmtDate(r.created_at)}`}<div>{r.created_by_email}</div></td>
                <td className="p-3 font-mono text-xs text-muted-foreground">{leftBase(r.stage) ? <><div className="font-sans font-semibold text-foreground">{finalReturnName(r.carrier)}</div>{r.sent_at ? fmtDate(r.sent_at) : "data não registrada"}<div>{r.sent_by_email}</div>{r.shipment?.reference && <div>Folha/comprovante: {r.shipment.reference}</div>}</> : "Ainda na base"}</td>
                <td className="space-x-1 whitespace-nowrap p-3 text-right">
                  <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => act.mutate({ id: r.id, kind: "arquivar" })}>Arquivar</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
