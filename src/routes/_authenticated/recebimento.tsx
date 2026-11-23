import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Download, ScanLine, Volume2, VolumeX, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Shell, Stat, headMeta } from "@/components/app/Shell";
import { ReceivingFilters, ReceivingSelect } from "@/components/app/ReceivingFilters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CARRIERS, exportXlsx, type Carrier } from "@/lib/returns";
import { bahiaDay, bahiaTime, carrierName, citiesFor, receivingSheets, validateReceiving, type ReceivingFilters as Filters, type ReceivingScan } from "@/lib/receiving";
import { fetchReceiving, receivingQuery, submitReceiving } from "@/lib/receiving.data";
import { useReceivingLive } from "@/hooks/use-receiving-live";
import { useReceivingSound } from "@/hooks/use-receiving-sound";

export const Route = createFileRoute("/_authenticated/recebimento")({
  head: () => headMeta("Recebimento — Blink Retornos", "Bipagem por cidade, monitoramento ao vivo e exportação de recebimentos independentes dos fluxos de devolução e SOC."),
  component: ReceivingPage,
});

function ReceivingPage() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const scanner = useRef("");
  const sound = useReceivingSound();
  const { live, recent } = useReceivingLive();
  const [carrier, setCarrier] = useState<Carrier>("shopee");
  const [city, setCity] = useState("");
  const [code, setCode] = useState("");
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; message: string } | null>(null);
  const [last, setLast] = useState<ReceivingScan | null>(null);
  const [filters, setFilters] = useState<Filters>(() => ({ carrier: "all", city: "all", period: "today", day: bahiaDay(new Date()) }));
  const query = useQuery(receivingQuery(filters));
  useEffect(() => {
    scanner.current = sessionStorage.getItem("blink-receiving-scanner") || crypto.randomUUID();
    sessionStorage.setItem("blink-receiving-scanner", scanner.current);
    const t = setInterval(() => setFilters((f) => ({ ...f, day: bahiaDay(new Date()) })), 60_000);
    return () => clearInterval(t);
  }, []);
  const selected = CARRIERS.find((c) => c.id === carrier);
  async function scan(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    await sound.activate();
    const error = validateReceiving(carrier, city, code);
    if (error) { lock.current = false; sound.play(false); setNotice({ error: true, message: error }); input.current?.focus(); return; }
    if (!scanner.current || !user.email) { lock.current = false; sound.play(false); setNotice({ error: true, message: "Sua sessão não está pronta. Reabra a tela e tente novamente; a leitura foi mantida." }); return; }
    setSaving(true); setNotice(null);
    try {
      const result = await submitReceiving({ carrier, city, code, scanned_by: user.id, scanned_by_email: user.email, scanner_id: scanner.current }, sound.play);
      if (result.duplicate) {
        setNotice({ error: true, message: `${result.row.code} já foi recebido em ${result.row.city}, em ${bahiaTime(result.row.scanned_at, true)}, por ${result.row.scanned_by_email}. Nenhuma nova leitura foi criada.` });
      } else {
        setCode(""); setLast(result.row);
        setNotice({ error: false, message: `${result.row.code} recebido em ${result.row.city} às ${bahiaTime(result.row.scanned_at)}.` });
        void qc.invalidateQueries({ queryKey: ["receiving"] });
      }
    } catch {
      setNotice({ error: true, message: "Não foi possível confirmar a gravação. A leitura foi mantida: confira a conexão e tente novamente. Se já foi salva, a nova tentativa mostrará o registro anterior." });
    } finally {
      lock.current = false; setSaving(false);
      requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
    }
  }
  async function download() {
    setExporting(true);
    try { const { rows } = await fetchReceiving(filters, true); exportXlsx(`blink-recebimentos-${filters.day}.xlsx`, receivingSheets(rows)); }
    catch { toast.error("Não foi possível exportar. Nenhuma planilha parcial foi gerada; tente novamente."); }
    finally { setExporting(false); }
  }
  return <Shell email={user.email ?? ""} title="Recebimento" subtitle="Entrada de pacotes por cidade">
    <section aria-label="Bipagem de recebimento" className="space-y-4 border-y py-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="flex items-center gap-2 font-semibold"><ScanLine className="size-5 text-primary" />Bipar pacotes</h2><Button variant="ghost" size="sm" onClick={sound.toggle} aria-pressed={sound.enabled}>{sound.enabled ? <Volume2 /> : <VolumeX />}{sound.enabled ? sound.ready ? "Som ligado" : "Ativar som" : "Som desligado"}</Button></div>
      <form onSubmit={scan} onPointerDown={() => void sound.activate()} onKeyDown={() => void sound.activate()} className="grid items-end gap-3 lg:grid-cols-[1fr_1fr_2fr_auto]">
        <fieldset disabled={saving} className="contents">
          <ReceivingSelect label="Transportadora deste recebimento" value={carrier} options={CARRIERS} onChange={(v) => { const next = CARRIERS.find((c) => c.id === v)?.id; if (next) { setCarrier(next); if (!citiesFor(next).includes(city)) setCity(""); } }} />
          <ReceivingSelect label="Cidade deste recebimento" value={city} options={citiesFor(carrier).map((name) => ({ id: name, name }))} onChange={(v) => { setCity(v); input.current?.focus(); }} />
          <label className="min-w-0 space-y-1.5 text-xs font-medium">{selected?.codeLabel ?? "Código"}<Input ref={input} aria-label="Código de recebimento" value={code} onChange={(e) => setCode(e.target.value)} placeholder={selected?.hint} autoComplete="off" autoCapitalize="characters" spellCheck={false} className="font-mono" disabled={saving} required maxLength={120} /></label>
          <Button type="submit" disabled={saving || !city || !code.trim()}><ScanLine />{saving ? "Salvando…" : "Receber"}</Button>
        </fieldset>
      </form>
      {saving && <p role="status" className="text-sm text-muted-foreground">Salvando… aguardando confirmação.</p>}
      {notice && <p role={notice.error ? "alert" : "status"} className={`break-words border-l-4 pl-3 text-sm ${notice.error ? "border-destructive text-destructive" : "border-primary text-primary"}`}>{notice.message}</p>}
    </section>
    <div className="grid gap-3 sm:grid-cols-3"><Stat label="Recebidos nos filtros" value={query.data?.total ?? "—"} tone="dark" /><Stat label="Bipagens na tabela" value={query.data?.rows.length ?? "—"} /><div className="rounded-md border bg-card p-4"><p className="text-xs text-muted-foreground">Último recebido neste computador</p><p className="mt-2 break-all font-mono font-semibold">{last?.code ?? "—"}</p>{last && <p className="mt-1 text-xs text-muted-foreground">{last.city} · {bahiaTime(last.scanned_at)}</p>}</div></div>
    <section aria-labelledby="receiving-feed-title" className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id="receiving-feed-title" className="text-lg font-semibold">Monitoramento de recebimentos</h2><p className="mt-1 text-xs text-muted-foreground">Últimos 200 recebidos · horário America/Bahia · <span role="status">{live ? "Ao vivo" : "Reconectando ao acompanhamento ao vivo…"}</span></p></div><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Atualizar recebimentos" disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw /></Button><Button variant="outline" onClick={download} disabled={exporting}><Download />{exporting ? "Exportando…" : "Exportar recebimentos"}</Button></div></div>
      <ReceivingFilters value={filters} onChange={setFilters} />
      {query.isPending ? <p className="py-12 text-center text-sm" role="status">Carregando recebimentos…</p> : query.isError ? <div role="alert"><p>Não foi possível carregar a tabela. Verifique a conexão.</p><Button variant="outline" onClick={() => void query.refetch()}>Tentar novamente</Button></div> : !query.data.rows.length ? <p role="status" className="py-12 text-center text-sm text-muted-foreground">Nenhum recebimento para os filtros selecionados.</p> : <Table><TableHeader><TableRow><TableHead>Horário da bipagem</TableHead><TableHead>Cidade</TableHead><TableHead>Transportadora</TableHead><TableHead>BR / AWB / Código</TableHead><TableHead>Bipado por</TableHead></TableRow></TableHeader><TableBody>{query.data.rows.map((r) => <TableRow key={r.id} className={recent.has(r.id) ? "bg-accent/15" : ""}><TableCell className="whitespace-nowrap font-mono">{bahiaTime(r.scanned_at)}<span className="block text-xs text-muted-foreground">{bahiaDay(r.scanned_at).split("-").reverse().join("/")}</span></TableCell><TableCell className="whitespace-nowrap">{r.city}</TableCell><TableCell className="whitespace-nowrap">{carrierName(r.carrier)}</TableCell><TableCell className="whitespace-nowrap font-mono font-semibold">{r.code}</TableCell><TableCell className="max-w-56 break-all text-xs">{r.scanned_by_email}</TableCell></TableRow>)}</TableBody></Table>}
    </section>
  </Shell>;
}