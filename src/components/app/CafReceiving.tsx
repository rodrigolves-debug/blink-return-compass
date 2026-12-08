import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileCheck2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { cafDetailQuery, cafLinkQuery, cafTripsQuery } from "@/lib/caf.data";
import { extractCaf, confirmCaf } from "@/lib/caf.functions";
import { NO_CAF, cafDescription, cafSheets, validateCafSources, type CafSource } from "@/lib/caf";
import { bahiaTime, citiesFor } from "@/lib/receiving";
import { exportXlsx } from "@/lib/returns";

export function CafReceiving({ tripId, onTrip }: { tripId: string; onTrip: (id: string) => void }) {
  const qc = useQueryClient();
  const trips = useQuery(cafTripsQuery);
  const detail = useQuery(cafDetailQuery(tripId));
  const extract = useServerFn(extractCaf);
  const confirm = useServerFn(confirmCaf);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestId = useRef("");
  const [open, setOpen] = useState(false);
  const [sources, setSources] = useState<CafSource[]>([]);
  const [files, setFiles] = useState<{ filename: string; base64: string }[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState("");
  const [showManifest, setShowManifest] = useState(false);
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | undefined;
    let disposed = false;
    let refresh: ReturnType<typeof setTimeout> | undefined;
    void supabase.auth.getSession().then(({ data }) => {
      if (disposed || !data.session) return;
      void supabase.realtime.setAuth(data.session.access_token);
      let subscribed = false;
      channel = supabase.channel(`receiving-caf:${data.session.user.id}`, { config: { private: true } }).on("broadcast", { event: "caf_changed" }, () => {
        if (!refresh) refresh = setTimeout(() => { refresh = undefined; void qc.invalidateQueries({ queryKey: ["receiving"] }); }, 250);
      }).subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        const cached = qc.getQueryState(cafTripsQuery.queryKey);
        if (subscribed || (cached && cached.fetchStatus !== "fetching" && Date.now() - cached.dataUpdatedAt > 10000)) void qc.invalidateQueries({ queryKey: ["receiving"] });
        subscribed = true;
      });
    });
    return () => { disposed = true; if (refresh) clearTimeout(refresh); if (channel) void supabase.removeChannel(channel); };
  }, [qc]);
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true); setError(""); setReviewed(false); requestId.current = "";
    try {
      for (const file of Array.from(list)) {
        if (file.size > 8_000_000) throw new Error(`${file.name}: limite de 8 MB por arquivo.`);
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
        const original = { filename: file.name, base64: btoa(binary) };
        const result = await extract({ data: original });
        setFiles((f) => [...f, original]); setSources((s) => [...s, ...result.sources]);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível ler a CAF. O que já foi lido foi mantido."); }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = ""; }
  }
  function update(index: number, patch: Partial<CafSource>) { setSources((s) => s.map((x, i) => i === index ? { ...x, ...patch } : x)); setReviewed(false); requestId.current = ""; }
  async function download() {
    setBusy(true);
    try {
      const fresh = await detail.refetch();
      if (fresh.error || !fresh.data) throw new Error("Exportação não confirmada");
      exportXlsx(`blink-caf-${fresh.data.name.replace(/[^\p{L}\p{N}-]/gu, "_")}.xlsx`, cafSheets(fresh.data.name, fresh.data.sources, fresh.data.matches));
    } catch { toast.error("Não foi possível exportar as CAFs. Nenhum arquivo parcial foi gerado."); }
    finally { setBusy(false); }
  }
  async function save() {
    const problem = validateCafSources(sources); if (problem) { setError(problem); return; }
    setBusy(true); setError("");
    try {
      if (!requestId.current) requestId.current = crypto.randomUUID();
      const id = await confirm({ data: { id: requestId.current, name, sources, files } });
      if (!id) throw new Error("Viagem não confirmada.");
      onTrip(id); void qc.invalidateQueries({ queryKey: ["receiving"] }); setOpen(false); setSources([]); setFiles([]); setName(""); setReviewed(false); requestId.current = "";
      toast.success("CAFs confirmadas. Viagem pronta para conferência.");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível confirmar a viagem."); }
    finally { setBusy(false); }
  }
  async function finalize() {
    if (!detail.data || !window.confirm(`Finalizar ${detail.data.name}? ${detail.data.sources.reduce((n, s) => n + s.items.length, 0) - detail.data.matches.length} AWBs continuarão pendentes. Novas bipagens nesta viagem serão bloqueadas.`)) return;
    setBusy(true);
    try { const result = await supabase.rpc("finalize_receiving_caf", { p_trip: tripId }); if (result.error) throw result.error; await qc.invalidateQueries({ queryKey: ["receiving"] }); toast.success("Viagem finalizada. Exportação disponível."); }
    catch { toast.error("Não foi possível finalizar. Tente novamente."); } finally { setBusy(false); }
  }
  const trip = detail.data;
  const issue = sources.length ? validateCafSources(sources) : null;
  return <section aria-label="CAFs Total Express" className="min-w-0 border-b pb-2">
    <div className="flex flex-wrap items-center gap-2">
      <FileCheck2 className="size-4 text-primary" /><h2 className="text-sm font-semibold">Conferência CAF · Total Express</h2>
      <Select value={tripId || "none"} onValueChange={(id) => onTrip(id === "none" ? "" : id)}><SelectTrigger aria-label="Viagem CAF" className="h-8 w-full sm:w-64"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Selecionar viagem</SelectItem>{trips.data?.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}{t.finalized_at ? " · Finalizada" : " · Aberta"}</SelectItem>)}</SelectContent></Select>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}><Upload />Carregar CAFs</Button>
      {trip && <><span className="text-xs">{trip.matches.length} de {trip.sources.reduce((n, s) => n + s.items.length, 0)} recebidos · {trip.finalized_at ? "Finalizada" : "Aberta"}</span><Button variant="ghost" size="sm" onClick={() => setShowManifest(true)}>Ver CAFs</Button><Button size="sm" variant="outline" disabled={busy} onClick={download}><Download />Exportar CAFs</Button><Button size="sm" disabled={busy || !!trip.finalized_at} onClick={finalize}>Finalizar</Button></>}
    </div>
    {(trips.isError || detail.isError) && <p role="alert" className="text-xs text-destructive">Não foi possível carregar as CAFs. <Button size="sm" variant="ghost" onClick={() => void qc.invalidateQueries({ queryKey: ["receiving"] })}>Tentar novamente</Button></p>}
    <Dialog open={open} onOpenChange={(v) => { if (!busy) setOpen(v); }}><DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] max-w-6xl flex-col overflow-hidden"><DialogHeader><DialogTitle>Carregar e revisar CAFs</DialogTitle></DialogHeader>
      <div className="flex flex-wrap items-end gap-2"><label className="min-w-0 flex-1 text-xs">Nome da viagem<Input value={name} maxLength={120} onChange={(e) => { setName(e.target.value); requestId.current = ""; }} placeholder="Total · 29/11" /></label><input ref={fileInput} type="file" multiple accept=".jpg,.jpeg,.png,.webp,.pdf,.xlsx,.xls,.csv" className="hidden" onChange={(e) => void upload(e.target.files)} /><Button variant="outline" disabled={busy} onClick={() => fileInput.current?.click()}><Upload />{busy ? "Processando…" : "Adicionar arquivos / fotos"}</Button></div>
      <div className="min-h-24 flex-1 space-y-4 overflow-auto">
        {sources.map((s, i) => <div key={`${i}:${s.filename}`} className="border-b pb-3">
          <div className="flex flex-wrap items-end gap-2"><span className="max-w-52 truncate text-xs" title={s.filename}>{s.filename}</span><label className="text-xs">CAF<Input className="h-8 w-28" aria-label={`CAF página ${i + 1}`} value={s.caf} onChange={(e) => update(i, { caf: e.target.value })} /></label><Select value={s.city || "none"} onValueChange={(city) => update(i, { city: city === "none" ? "" : city })}><SelectTrigger className="h-8 w-40" aria-label={`Cidade CAF página ${i + 1}`}><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">Revisar cidade</SelectItem>{citiesFor("total_express").map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>{(["page", "pages", "total"] as const).map((key) => <label key={key} className="text-xs">{key === "page" ? "Página" : key === "pages" ? "De" : "Total CAF"}<Input type="number" className="h-8 w-20" min={key === "total" ? 0 : 1} value={s[key]} onChange={(e) => update(i, { [key]: Number(e.target.value) })} /></label>)}<Button size="icon" variant="ghost" aria-label={`Remover página ${i + 1} da prévia`} onClick={() => { setSources((rows) => rows.filter((_, n) => n !== i)); setReviewed(false); requestId.current = ""; }}><X /></Button></div>
          {s.warnings.length > 0 && <p className="my-2 text-xs text-warning" role="alert">{s.warnings.join(" · ")}</p>}
          <details className="my-2 text-xs"><summary>Cabeçalho original</summary>{s.header.map((h, n) => <p key={n}>{h.field}: {h.value}</p>)}</details>
          <div className="max-h-64 overflow-auto"><table className="min-w-[1500px] text-xs"><thead className="sticky top-0 bg-muted"><tr>{["AWB", "Destinatário", "Endereço", "Peso", "Embarcador", "Tipo", "Serviço", "Rota", "NF", "CEP", "Observação", "Demais campos"].map((h) => <th className="border p-1 text-left" key={h}>{h}</th>)}</tr></thead><tbody>{s.items.map((item, row) => <tr key={row}>{(["awb", "recipient", "address", "weight", "shipper", "type", "service", "route", "invoice", "postcode", "observation"] as const).map((key) => <td className="border p-0" key={key}><Input aria-label={`${key} página ${i + 1} linha ${row + 1}`} className={`h-8 rounded-none border-0 text-xs ${key === "address" ? "min-w-80" : key === "awb" ? "min-w-48 font-mono" : key === "recipient" || key === "shipper" ? "min-w-52" : "min-w-28"}`} value={item[key]} onChange={(e) => update(i, { items: s.items.map((r, n) => n === row ? { ...r, [key]: e.target.value } : r) })} /></td>)}<td className="border px-2">{item.extra.map((x) => `${x.field}: ${x.value}`).join(" | ")}</td></tr>)}</tbody></table></div>
        </div>)}
      </div>
      {(error || issue) && <p role="alert" className="text-sm text-destructive">{error || issue}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-sm"><Checkbox checked={reviewed} onCheckedChange={(v) => setReviewed(v === true)} />Revisei AWBs, dados e todas as páginas</label><Button disabled={busy || !reviewed || !name.trim() || !sources.length || !!issue} onClick={save}>Confirmar viagem</Button></div>
    </DialogContent></Dialog>
    <Dialog open={showManifest} onOpenChange={setShowManifest}><DialogContent aria-describedby={undefined} className="max-w-5xl"><DialogHeader><DialogTitle>{trip?.name} · CAFs</DialogTitle></DialogHeader><div className="max-h-[70dvh] overflow-auto"><table className="w-full min-w-[850px] text-xs"><thead className="sticky top-0 bg-muted"><tr>{["CAF", "Cidade", "AWB", "Situação", "Destinatário", "Endereço", "Peso"].map((h) => <th key={h} className="border p-2 text-left">{h}</th>)}</tr></thead><tbody>{trip?.sources.flatMap((s) => s.items.map((r) => <tr key={r.awb}>{[s.caf, s.city, r.awb, trip.matches.some((m) => m.code === r.awb) ? "Recebido" : "Pendente", r.recipient, r.address, r.weight].map((v, i) => <td key={i} className="border p-2">{v}</td>)}</tr>))}</tbody></table></div></DialogContent></Dialog>
  </section>;
}
/** Dados confirmados na CAF para uma AWB Total, com recebimento real da base. Nunca inventa dados. */
export function CafAwbCard({ awb, fallbackReceivedAt, quiet = false }: { awb: string; fallbackReceivedAt?: string | null; quiet?: boolean }) {
  const q = useQuery(cafLinkQuery(awb.trim().toUpperCase()));
  if (!awb.trim()) return null;
  if (quiet && !q.data) return null;
  if (q.isPending) return <p className="text-xs text-muted-foreground">Buscando dados CAF de {awb}…</p>;
  if (q.isError) return <p role="alert" className="text-xs text-destructive">Não foi possível consultar os dados CAF de {awb}.</p>;
  const l = q.data;
  if (!l) return <p role="status" className="rounded-md border border-warning bg-warning/10 p-2 text-xs"><b>{NO_CAF}</b> · {awb} não está em nenhuma CAF confirmada.{fallbackReceivedAt ? ` Recebido em ${bahiaTime(fallbackReceivedAt, true)}.` : ""}</p>;
  const at = l.received_at ?? fallbackReceivedAt;
  const fields: [string, string][] = [["Viagem", l.trip || "—"], ["CAF", l.caf ?? ""], ["AWB", l.awb], ["Recebido em", at ? bahiaTime(at, true) : "Não recebido na base"], ["Produto/Descrição", cafDescription(l) || "Não informado na CAF"], ["Peso", l.weight || "—"], ["Destinatário", l.recipient || "—"], ["Endereço", l.address || "—"], ["Cidade", l.city || "—"]];
  return <dl aria-label={`Dados CAF ${l.awb}`} className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border bg-card p-2 text-xs sm:grid-cols-4">{fields.map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-muted-foreground">{k}</dt><dd className="truncate font-medium" title={v}>{v}</dd></div>)}</dl>;
}
